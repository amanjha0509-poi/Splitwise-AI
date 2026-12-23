const express = require('express');
const { z } = require('zod');
const Group = require('../models/group');
const Expense = require('../models/expense');
const Settlement = require('../models/settlement');
const User = require('../models/user');
const authMiddleware = require('../middleware/auth');
const { simplifyDebts } = require('../utils/debtSimplifier');

const router = express.Router();

const createGroupSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(200).optional(),
  memberEmails: z.array(z.string().email()).optional(),
});

// POST /api/groups - Create a new group
router.post('/', authMiddleware, async (req, res) => {
  try {
    const parsed = createGroupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { name, description, memberEmails = [] } = parsed.data;
    const memberIds = new Set([req.userId]);

    if (memberEmails.length > 0) {
      const users = await User.find({ email: { $in: memberEmails } }).select('_id');
      users.forEach((u) => memberIds.add(u._id.toString()));
    }

    const group = await Group.create({
      name,
      description: description || '',
      createdBy: req.userId,
      members: Array.from(memberIds),
    });

    await group.populate('members', 'name email upiId');
    res.status(201).json({ group });
  } catch (err) {
    res.status(500).json({ error: 'Server error creating group.' });
  }
});

// GET /api/groups - List all groups the logged-in user belongs to
router.get('/', authMiddleware, async (req, res) => {
  try {
    const groups = await Group.find({ members: req.userId })
      .populate('members', 'name email upiId')
      .sort({ updatedAt: -1 });
    res.json({ groups });
  } catch (err) {
    res.status(500).json({ error: 'Server error fetching groups.' });
  }
});

// POST /api/groups/:groupId/members - Add an existing user to a group by email
router.post('/:groupId/members', authMiddleware, async (req, res) => {
  try {
    const email = (req.body.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ error: 'Email is required.' });
    }

    const group = await Group.findById(req.params.groupId);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    const isMember = group.members.some((m) => m.toString() === req.userId);
    if (!isMember) {
      return res.status(403).json({ error: 'You are not a member of this group.' });
    }

    const userToAdd = await User.findOne({ email }).select('_id name email upiId');
    if (!userToAdd) {
      return res.status(404).json({ error: 'No account found with that email.' });
    }

    const alreadyInGroup = group.members.some(
      (m) => m.toString() === userToAdd._id.toString()
    );
    if (!alreadyInGroup) {
      group.members.push(userToAdd._id);
      await group.save();
    }

    await group.populate('members', 'name email upiId');
    res.json({ group });
  } catch (err) {
    res.status(500).json({ error: 'Server error adding member.' });
  }
});

// GET /api/groups/:groupId/balances - Get simplified debts & net balances
router.get('/:groupId/balances', authMiddleware, async (req, res) => {
  try {
    const group = await Group.findById(req.params.groupId).populate(
      'members',
      'name email upiId'
    );
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    const isMember = group.members.some((m) => m._id.toString() === req.userId);
    if (!isMember) {
      return res.status(403).json({ error: 'You are not a member of this group.' });
    }

    const expenses = await Expense.find({ group: group._id });
    const settlements = await Settlement.find({
      group: group._id,
      status: 'confirmed',
    });

    const result = simplifyDebts(expenses, settlements);

    // Attach member details to make the frontend UI easy to render
    const memberMap = {};
    group.members.forEach((m) => {
      memberMap[m._id.toString()] = {
        id: m._id,
        name: m.name,
        email: m.email,
        upiId: m.upiId,
      };
    });

    const detailedTransactions = result.transactions.map((tx) => ({
      from: memberMap[tx.from] || { id: tx.from },
      to: memberMap[tx.to] || { id: tx.to },
      amount: tx.amount,
      // Ready-to-use UPI deep link if the receiver has a UPI ID
      upiLink:
        memberMap[tx.to]?.upiId
          ? `upi://pay?pa=${encodeURIComponent(memberMap[tx.to].upiId)}&pn=${encodeURIComponent(
              memberMap[tx.to].name
            )}&am=${tx.amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(
              `Splitwise-AI: ${group.name}`
            )}`
          : null,
    }));

    res.json({
      group: { id: group._id, name: group.name },
      netBalances: result.netBalances,
      transactions: detailedTransactions,
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error calculating balances.' });
  }
});

module.exports = router;

