const express = require('express');
const { z } = require('zod');
const Expense = require('../models/expense');
const Group = require('../models/group');
const authMiddleware = require('../middleware/auth');

const router = express.Router();

const createExpenseSchema = z.object({
  groupId: z.string().min(1),
  description: z.string().min(1).max(120),
  totalAmount: z.number().positive(),
  paidBy: z.string().min(1),
  splitType: z.enum(['equal', 'exact', 'percentage', 'itemized']).default('equal'),
  splits: z
    .array(
      z.object({
        user: z.string().min(1),
        amountOwed: z.number().min(0),
      })
    )
    .min(1),
  items: z
    .array(
      z.object({
        name: z.string(),
        price: z.number().min(0),
        qty: z.number().positive().default(1),
        dietary: z.enum(['veg', 'non-veg', 'other']).default('other'),
        sharedBy: z.array(z.string()).default([]),
      })
    )
    .optional(),
  taxAndTip: z.number().min(0).optional(),
});

const updateExpenseSchema = createExpenseSchema.partial().omit({ groupId: true });

// POST /api/expenses - Add a new expense to a group
router.post('/', authMiddleware, async (req, res) => {
  try {
    const parsed = createExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { groupId, description, totalAmount, paidBy, splitType, splits, items, taxAndTip } =
      parsed.data;

    const group = await Group.findById(groupId);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    const isMember = group.members.some((m) => m.toString() === req.userId);
    if (!isMember) {
      return res.status(403).json({ error: 'You are not a member of this group.' });
    }

    const splitSum = splits.reduce((sum, s) => sum + s.amountOwed, 0);
    if (Math.abs(splitSum - totalAmount) > 0.05) {
      return res.status(400).json({
        error: `Split amounts (${splitSum.toFixed(2)}) must add up to totalAmount (${totalAmount.toFixed(2)}).`,
      });
    }

    const expense = await Expense.create({
      group: groupId,
      description,
      totalAmount,
      paidBy,
      splitType,
      splits,
      items: items || [],
      taxAndTip: taxAndTip || 0,
    });

    await expense.populate('paidBy', 'name email');
    await expense.populate('splits.user', 'name email');

    res.status(201).json({ expense });
  } catch (err) {
    res.status(500).json({ error: 'Server error creating expense.' });
  }
});

// GET /api/expenses/group/:groupId - Get all expenses for a group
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

    const expenses = await Expense.find({ group: req.params.groupId })
      .populate('paidBy', 'name email')
      .populate('splits.user', 'name email')
      .sort({ createdAt: -1 });

    res.json({ expenses });
  } catch (err) {
    res.status(500).json({ error: 'Server error fetching expenses.' });
  }
});

// PUT /api/expenses/:id - Edit an existing expense
router.put('/:id', authMiddleware, async (req, res) => {
  try {
    const parsed = updateExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const expense = await Expense.findById(req.params.id);
    if (!expense) {
      return res.status(404).json({ error: 'Expense not found.' });
    }

    const group = await Group.findById(expense.group);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    const isMember = group.members.some((m) => m.toString() === req.userId);
    if (!isMember) {
      return res.status(403).json({ error: 'You are not a member of this group.' });
    }

    const nextTotal = parsed.data.totalAmount ?? expense.totalAmount;
    const nextSplits = parsed.data.splits ?? expense.splits;

    const splitSum = nextSplits.reduce((sum, s) => sum + s.amountOwed, 0);
    if (Math.abs(splitSum - nextTotal) > 0.05) {
      return res.status(400).json({
        error: `Split amounts (${splitSum.toFixed(2)}) must add up to totalAmount (${nextTotal.toFixed(2)}).`,
      });
    }

    if (parsed.data.description !== undefined) expense.description = parsed.data.description;
    if (parsed.data.totalAmount !== undefined) expense.totalAmount = parsed.data.totalAmount;
    if (parsed.data.paidBy !== undefined) expense.paidBy = parsed.data.paidBy;
    if (parsed.data.splitType !== undefined) expense.splitType = parsed.data.splitType;
    if (parsed.data.splits !== undefined) expense.splits = parsed.data.splits;
    if (parsed.data.items !== undefined) expense.items = parsed.data.items;
    if (parsed.data.taxAndTip !== undefined) expense.taxAndTip = parsed.data.taxAndTip;

    await expense.save();
    await expense.populate('paidBy', 'name email');
    await expense.populate('splits.user', 'name email');

    res.json({ expense });
  } catch (err) {
    res.status(500).json({ error: 'Server error updating expense.' });
  }
});

// DELETE /api/expenses/:id - Delete an expense
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const expense = await Expense.findById(req.params.id);
    if (!expense) {
      return res.status(404).json({ error: 'Expense not found.' });
    }

    const group = await Group.findById(expense.group);
    if (!group) {
      return res.status(404).json({ error: 'Group not found.' });
    }

    const isMember = group.members.some((m) => m.toString() === req.userId);
    if (!isMember) {
      return res.status(403).json({ error: 'You are not a member of this group.' });
    }

    await Expense.findByIdAndDelete(req.params.id);
    res.json({ message: 'Expense deleted.' });
  } catch (err) {
    res.status(500).json({ error: 'Server error deleting expense.' });
  }
});

module.exports = router;
