const cron = require('node-cron');
const Student = require('../models/StudentModel');
const { sendToToken } = require('./sendNotification');

async function runFeeExpiryReminders() {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const students = await Student.find({
      isActive: { $ne: false },
      fcmToken: { $ne: null },
      planValidTill: { $ne: null },
    }).select('name fcmToken planValidTill seatNumber');

    for (const student of students) {
      const validTill = new Date(student.planValidTill);
      validTill.setHours(0, 0, 0, 0);

      const daysLeft = Math.round((validTill - today) / (1000 * 60 * 60 * 24));

      // Sirf 3, 2, 1, 0 (today), ya -1 (yesterday expired) par reminder bhejo
      if (![3, 2, 1, 0, -1].includes(daysLeft)) continue;

      let title = 'Fee Renewal Reminder';
      let body = '';

      if (daysLeft > 0) {
        body = `Hi ${student.name}, aapka library plan ${daysLeft} din me expire hone wala hai. Please renew karein.`;
      } else if (daysLeft === 0) {
        title = 'Plan Expires Today ⚠️';
        body = `Hi ${student.name}, aapka New Ethics Library plan aaj expire ho raha hai. Seat ${
          student.seatNumber || ''
        } retain karne ke liye renew karein.`;
      } else {
        title = 'Plan Expired';
        body = `Hi ${student.name}, aapka library plan kal expire ho gaya tha. Please jald renew karein.`;
      }

      await sendToToken(student.fcmToken, {
        title,
        body,
        data: {
          type: 'fee_reminder',
          daysLeft,
        },
      });
    }

    console.log('✅ Fee expiry reminder job completed');
  } catch (err) {
    console.error('Fee reminder job error:', err.message);
  }
}

function startFeeReminderCron() {
  // Roz subah 9:00 AM IST par chalega
  cron.schedule('0 9 * * *', runFeeExpiryReminders, {
    timezone: 'Asia/Kolkata',
  });
  console.log('⏰ Fee expiry reminder cron scheduled (9:00 AM IST daily)');
}

module.exports = { startFeeReminderCron, runFeeExpiryReminders };