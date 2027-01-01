const StudentModel = require('../models/StudentModel.js');
const NotificationModel = require('../models/NotificationModel.js');
const { sendToToken } = require('../utils/sendNotification');

const formatDate = (dateVal) =>
  new Date(dateVal).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

const getDaysLeft = (validTill) => {
  if (!validTill) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = new Date(validTill);
  end.setHours(0, 0, 0, 0);
  return Math.round((end - today) / (1000 * 60 * 60 * 24));
};

// GET /api/payments/expiring
exports.getExpiringPlans = async (req, res) => {
  try {
    const students = await StudentModel.find({
      isActive: { $ne: false },
    }).select(
      'name regNo mobileNumber seatNumber seatType shift startTime endTime monthlyFee planDurationMonths lastPaymentDate planValidTill paymentStatus fcmToken'
    );

    const data = students
      .map((s) => {
        const daysLeft = getDaysLeft(s.planValidTill);
        let statusLabel = 'No Plan / Pending';

        if (daysLeft !== null) {
          if (daysLeft < 0) {
            statusLabel = `Expired ${Math.abs(daysLeft)} day(s) ago`;
          } else if (daysLeft === 0) {
            statusLabel = 'Expires Today';
          } else {
            statusLabel = `${daysLeft} day(s) left`;
          }
        }

        return {
          ...s.toObject(),
          daysLeft,
          statusLabel,
          hasPushEnabled: Boolean(s.fcmToken),
        };
      })
      .filter(
        (s) => s.daysLeft === null || (s.daysLeft >= -5 && s.daysLeft <= 10)
      )
      .sort((a, b) => (a.daysLeft ?? -999) - (b.daysLeft ?? -999));

    return res.status(200).json({
      success: true,
      count: data.length,
      data,
    });
  } catch (err) {
    console.error('Error in getExpiringPlans:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal Server Error',
    });
  }
};

// POST /api/payments/record (Renew payment + Save Notification + Auto FCM Push)
exports.recordPayment = async (req, res) => {
  try {
    const { studentId, amount, months = 1, paymentDate, seatType } = req.body;

    if (!studentId || amount === undefined) {
      return res.status(400).json({
        success: false,
        message: 'studentId and amount are required.',
      });
    }

    const student = await StudentModel.findById(studentId);
    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found.',
      });
    }

    const paidOn = paymentDate ? new Date(`${paymentDate}T00:00:00`) : new Date();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const baseDate =
      student.planValidTill && new Date(student.planValidTill) > today
        ? new Date(student.planValidTill)
        : paidOn;

    const newValidTill = new Date(baseDate);
    newValidTill.setMonth(newValidTill.getMonth() + Number(months));

    student.monthlyFee = Number(amount);
    student.planDurationMonths = Number(months);
    student.lastPaymentDate = paidOn;
    student.planValidTill = newValidTill;
    student.paymentStatus = 'paid';
    if (seatType) student.seatType = seatType;

    await student.save();

    const title = 'Payment Received';
    const body = `Thank you ${student.name}! ₹${amount} received (${months}M). Valid till ${formatDate(
      newValidTill
    )}.`;

    // Save in MongoDB Notification Box
    await NotificationModel.create({
      student: student._id,
      title,
      body,
      type: 'payment',
    }).catch((err) => console.error('Notification DB save failed:', err.message));

    // Non-blocking FCM Payment Confirmation
    if (student.fcmToken) {
      sendToToken(student.fcmToken, {
        title,
        body,
        data: {
          type: 'payment_confirmed',
          validTill: newValidTill.toISOString(),
        },
      }).catch((err) => console.error('Payment push failed:', err.message));
    }

    return res.status(200).json({
      success: true,
      message: `Payment recorded! Valid till ${newValidTill.toISOString().split('T')[0]}`,
      data: student,
    });
  } catch (err) {
    console.error('Error in recordPayment:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal Server Error',
    });
  }
};

// PUT /api/payments/edit/:studentId
exports.editPayment = async (req, res) => {
  try {
    const { studentId } = req.params;
    const {
      amount,
      months,
      paymentDate,
      planValidTill,
      paymentStatus,
      seatType,
    } = req.body;

    const student = await StudentModel.findById(studentId);
    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found.',
      });
    }

    if (amount !== undefined) student.monthlyFee = Number(amount);
    if (months !== undefined) student.planDurationMonths = Number(months);
    if (paymentDate) student.lastPaymentDate = new Date(`${paymentDate}T00:00:00`);
    if (planValidTill) student.planValidTill = new Date(`${planValidTill}T00:00:00`);
    if (paymentStatus !== undefined) student.paymentStatus = paymentStatus;
    if (seatType !== undefined) student.seatType = seatType;

    await student.save();

    return res.status(200).json({
      success: true,
      message: 'Payment details updated successfully!',
      data: student,
    });
  } catch (err) {
    console.error('Error in editPayment:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal Server Error',
    });
  }
};

// POST /api/payments/send-reminders
// exports.sendFeeReminders = async (req, res) => {
//   try {
//     const { days, forceAll = false } = req.body || {};
//     const allowedDays =
//       Array.isArray(days) && days.length > 0
//         ? days.map(Number)
//         : [3, 2, 1, 0, -1];

//     const students = await StudentModel.find({
//       isActive: { $ne: false },
//       planValidTill: { $ne: null },
//     }).select('name fcmToken planValidTill seatNumber');

//     let sentCount = 0;
//     let savedCount = 0;
//     let skippedCount = 0;
//     const targets = [];

//     for (const student of students) {
//       const daysLeft = getDaysLeft(student.planValidTill);

//       if (!forceAll && !allowedDays.includes(daysLeft)) {
//         skippedCount++;
//         continue;
//       }

//       let title = 'Fee Renewal Reminder';
//       let body = `Hi ${student.name}, your library plan expires in ${daysLeft} day(s). Please renew on time.`;

//       if (daysLeft === 0) {
//         title = 'Plan Expires Today';
//         body = `Hi ${student.name}, your plan expires today. Renew to retain seat ${
//           student.seatNumber || ''
//         }.`;
//       } else if (daysLeft === -1) {
//         title = 'Plan Expired';
//         body = `Hi ${student.name}, your library plan expired yesterday. Please renew as soon as possible.`;
//       }

//       await NotificationModel.create({
//         student: student._id,
//         title,
//         body,
//         type: 'fee_reminder',
//       });
//       savedCount++;

//       let pushResult = { success: false, reason: 'No FCM token' };
//       if (student.fcmToken) {
//         pushResult = await sendToToken(student.fcmToken, {
//           title,
//           body,
//           data: {
//             type: 'fee_reminder',
//             daysLeft: String(daysLeft),
//             url: '/student',
//           },
//         });
//         if (pushResult?.success) sentCount++;
//       }

//       targets.push({
//         studentId: student._id,
//         name: student.name,
//         daysLeft,
//         tokenTail: student.fcmToken ? student.fcmToken.slice(-12) : null,
//         pushSuccess: Boolean(pushResult?.success),
//         messageId: pushResult?.messageId || null,
//       });
//     }

//     console.log('Fee reminder targets:', targets);

//     return res.status(200).json({
//       success: true,
//       message: `Fee reminders saved for ${savedCount} student(s), push sent to ${sentCount} (${skippedCount} not due today).`,
//       savedCount,
//       sentCount,
//       skippedCount,
//       targets,
//     });
//   } catch (err) {
//     console.error('Error in sendFeeReminders:', err);
//     return res.status(500).json({
//       success: false,
//       message: 'Failed to send fee reminders.',
//     });
//   }
// };

exports.sendFeeReminders = async (req, res) => {
  try {
    const { days, forceAll = false } = req.body || {};
    const allowedDays =
      Array.isArray(days) && days.length > 0
        ? days.map(Number)
        : [3, 2, 1, 0, -1];

    const students = await StudentModel.find({
      isActive: { $ne: false },
      planValidTill: { $ne: null },
    }).select('name fcmToken planValidTill seatNumber');

    let sentCount = 0;
    let savedCount = 0;
    let skippedCount = 0;
    const targets = [];

    for (const student of students) {
      const daysLeft = getDaysLeft(student.planValidTill);

      if (!forceAll && !allowedDays.includes(daysLeft)) {
        skippedCount++;
        continue;
      }

      let title = 'Fee Renewal Reminder';
      let body = `Hi ${student.name}, your library plan expires in ${daysLeft} day(s). Please renew on time.`;

      if (daysLeft === 0) {
        title = 'Plan Expires Today';
        body = `Hi ${student.name}, your plan expires today. Renew to retain seat ${
          student.seatNumber || ''
        }.`;
      } else if (daysLeft === -1) {
        title = 'Plan Expired';
        body = `Hi ${student.name}, your library plan expired yesterday. Please renew as soon as possible.`;
      }

      await NotificationModel.create({
        student: student._id,
        title,
        body,
        type: 'fee_reminder',
      });
      savedCount++;

      let pushResult = { success: false, reason: 'No FCM token' };
      if (student.fcmToken) {
        pushResult = await sendToToken(student.fcmToken, {
          title,
          body,
          data: {
            type: 'fee_reminder',
            daysLeft: String(daysLeft),
            url: '/student',
          },
        });
        if (pushResult?.success) sentCount++;
      }

      targets.push({
        studentId: student._id,
        name: student.name,
        daysLeft,
        tokenTail: student.fcmToken ? student.fcmToken.slice(-12) : null,
        pushSuccess: Boolean(pushResult?.success),
        messageId: pushResult?.messageId || null,
      });
    }

    return res.status(200).json({
      success: true,
      message: `Fee reminders saved for ${savedCount} student(s), push sent to ${sentCount} (${skippedCount} not due today).`,
      savedCount,
      sentCount,
      skippedCount,
      targets,
    });
  } catch (err) {
    console.error('Error in sendFeeReminders:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to send fee reminders.',
    });
  }
};