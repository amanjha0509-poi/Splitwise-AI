const mongoose = require('mongoose');

const settlementSchema = new mongoose.Schema(
  {
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
    },
    fromUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true, // Person paying
    },
    toUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true, // Person receiving
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    method: {
      type: String,
      enum: ['upi', 'cash', 'bank_transfer'],
      default: 'upi',
    },
    utrNumber: {
      type: String,
      trim: true,
      default: '', // Optional UPI reference/UTR number for proof
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed'],
      default: 'pending', // Receiver confirms once money hits their bank
    },
    confirmedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Settlement', settlementSchema);
