const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    // Agar specific student ko bheji hai to uska ID; agar Broadcast (sabko) hai to null
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      default: null,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    body: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ['broadcast', 'fee_reminder', 'attendance', 'payment', 'general'],
      default: 'general',
    },
    readBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student',
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model('Notification', notificationSchema);