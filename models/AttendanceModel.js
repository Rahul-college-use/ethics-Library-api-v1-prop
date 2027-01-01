const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student', // apne Student model ke exact naam se match kar lena
      required: true,
    },
    regNo: {
      type: String,
      required: true,
    },
    date: {
      type: String, // format: "YYYY-MM-DD"
      required: true,
    },
    checkInTime: {
      type: String, // format: "HH:mm:ss"
      required: true,
    },
    checkOutTime: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ['present'],
      default: 'present',
    },
  },
  { timestamps: true }
);

// Ek student ek din me sirf ek baar entry bana sakta hai
attendanceSchema.index({ student: 1, date: 1 }, { unique: true });

module.exports = mongoose.model('Attendance', attendanceSchema);