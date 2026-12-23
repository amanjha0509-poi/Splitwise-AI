const express = require('express');
const { z } = require('zod');
const Settlement = require('../models/settlement');
const Group = require('../models/group');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

const createSettlementSchema = z.object({
  groupId: z.string().min(1),
  toUser: z.string().min(1),
  amount: z.number().positive(),
  method: z.enum(['upi', 'cash', 'bank_transfer']).default('upi'),
  utrNumber: z.string().max(40).optional(),
});

// POST /api/settlements - Payer records a payment they sent
router.post('/', authMiddleware, async (req, res) => {
  try {
    const parsed = createSettlementSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { groupId, toUser, amount, method, utrNumber } = parsed.data;

    const group = await Group.findById(groupId);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    const isMember = group.members.some((m) => m.toString() === req.userId);
    if (!isMember) {
      return res.status(403).json({ error: 'You are not a member of this group.' });
    }

    const settlement = await Settlement.create({
      group: groupId,
      fromUser: req.userId,
      toUser,
      amount,
      method,
      utrNumber: utrNumber || '',
      status: 'pending',
    });

    await settlement.populate('fromUser toUser', 'name email upiId');
    res.status(201).json({ settlement });
  } catch (err) {
    res.status(500).json({ error: 'Server error recording settlement.' });
  }
});

// PATCH /api/settlements/:id/confirm - Receiver confirms money was received
router.patch('/:id/confirm', authMiddleware, async (req, res) => {
  try {
    const settlement = await Settlement.findById(req.params.id);
    if (!settlement) {
      return res.status(404).json({ error: 'Settlement not found.' });
    }

    if (settlement.toUser.toString() !== req.userId) {
      return res
        .status(403)
        .json({ error: 'Only the receiver can confirm this payment.' });
    }

    if (settlement.status === 'confirmed') {
      return res.status(400).json({ error: 'Settlement is already confirmed.' });
    }

    settlement.status = 'confirmed';
    settlement.confirmedAt = new Date();
    await settlement.save();

    await settlement.populate('fromUser toUser', 'name email upiId');
    res.json({ settlement });
  } catch (err) {
    res.status(500).json({ error: 'Server error confirming settlement.' });
  }
});

// GET /api/settlements/group/:groupId - List all settlements for a group
router.get('/group/:groupId', authMiddleware, async (req, res) => {
  try {
    const group = await Group.findById(req.params.groupId);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    const isMember = group.members.some((m) => m.toString() === req.userId);
    if (!isMember) {
      return res.status(403).json({ error: 'You are not a member of this group.' });
    }

    const settlements = await Settlement.find({ group: req.params.groupId })
      .populate('fromUser toUser', 'name email upiId')
      .sort({ createdAt: -1 });

    res.json({ settlements });
  } catch (err) {
    res.status(500).json({ error: 'Server error fetching settlements.' });
  }
});

module.exports = router;
