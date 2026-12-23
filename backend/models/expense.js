const mongoose = require('mongoose');

const expenseSchema = new mongoose.Schema(
  {
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
    },
    description: {
      type: String,
      required: true,
      trim: true, // e.g., "Dinner at Spice Garden"
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    splitType: {
      type: String,
      enum: ['equal', 'exact', 'percentage', 'itemized'],
      default: 'equal',
    },
    // Who owes how much for this bill (calculated & verified on the backend)
    splits: [
      {
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          required: true,
        },
        amountOwed: {
          type: Number,
          required: true,
          min: 0,
        },
      },
    ],
    // Used when splitType is 'itemized' (e.g., from the GenAI bill scanner)
    items: [
      {
        name: { type: String, trim: true },
        price: { type: Number, min: 0 },
        qty: { type: Number, default: 1 },
        dietary: {
          type: String,
          enum: ['veg', 'non-veg', 'other'],
          default: 'other',
        },
        sharedBy: [
          {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
          },
        ],
      },
    ],
    taxAndTip: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Expense', expenseSchema);
