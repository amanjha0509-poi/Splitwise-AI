const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    upiId: {
      type: String,
      trim: true,
      default: '', // e.g., name@okicici for direct UPI settlements
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
