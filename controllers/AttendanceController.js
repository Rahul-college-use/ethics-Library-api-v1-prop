const AttendanceModel = require('../models/AttendanceModel.js');
const StudentModel = require('../models/StudentModel.js');
const { sendToToken } = require('../utils/sendNotification');
const LIBRARY_QR_CODE = process.env.ATTENDANCE_QR_CODE || 'NEL-LIBRARY-GATE-2026';

// Helper: Current IST/local time "HH:mm:ss" aur minutes nikalne ke liye
function getNowTimeInfo() {
  const now = new Date();
  const today = now.toISOString().split('T')[0]; // "YYYY-MM-DD"
  const currentTime = now.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const [hh, mm] = currentTime.split(':').map(Number);
  return {
    now,
    today,
    currentTime,
    currentMinutes: hh * 60 + mm,
  };
}

// Helper: "HH:mm" string ko minutes me convert kare
function timeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

// Helper: Jo students inside hain aur unka shift endTime nikal chuka hai, unhe auto check-out kare
async function autoCheckoutExpiredShifts(targetDate) {
  const { today, currentMinutes } = getNowTimeInfo();

  // Sirf aaj ya pichhle dino ke unclosed records check karein
  if (targetDate > today) return;

  const openRecords = await AttendanceModel.find({
    date: targetDate,
    checkOutTime: null,
  });

  if (openRecords.length === 0) return;

  const studentIds = openRecords.map((r) => r.student).filter(Boolean);
  const students = await StudentModel.find({ _id: { $in: studentIds } }).select(
    '_id name endTime fcmToken'
  );

  const studentMap = {};
  students.forEach((s) => {
    studentMap[String(s._id)] = s;
  });

  const updates = [];
  for (const record of openRecords) {
    const student = studentMap[String(record.student)];
    const endTime = student?.endTime;
    const endMinutes = timeToMinutes(endTime);
    if (endMinutes === null) continue;

    // Agar pichhla din hai to force checkout, warna aaj ke liye currentMinutes >= endMinutes check
    const isPastDay = targetDate < today;
    const isShiftOver = isPastDay || currentMinutes >= endMinutes;

    if (isShiftOver) {
      const formattedEnd = endTime.length === 5 ? `${endTime}:00` : endTime;
      updates.push(
        AttendanceModel.updateOne(
          { _id: record._id },
          { $set: { checkOutTime: formattedEnd } }
        ).then(() => {
          if (student?.fcmToken) {
            sendToToken(student.fcmToken, {
              title: 'Auto Check-Out Recorded',
              body: `Hi ${student.name || 'Student'}, aapka shift end (${formattedEnd}) hone par auto check-out mark ho gaya.`,
              data: {
                type: 'attendance_auto_checkout',
                date: targetDate,
              },
            }).catch((err) =>
              console.error('Auto check-out push failed:', err.message)
            );
          }
        })
      );
    }
  }

  if (updates.length > 0) {
    await Promise.all(updates);
  }
}

exports.getQrCode = (req, res) => {
  return res.status(200).json({
    success: true,
    qrCode: LIBRARY_QR_CODE,
    libraryName: 'NEL Library',
  });
};

exports.markAttendance = async (req, res) => {
  try {
    const { qrCode } = req.body;
    const rawUser = req.student || req.user;

    if (!rawUser) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Student login zaroori hai',
      });
    }

    if (!qrCode || qrCode.trim() !== LIBRARY_QR_CODE) {
      return res.status(400).json({
        success: false,
        message: 'Invalid QR Code! Kripya sirf library ke gate wala QR scan karein.',
      });
    }

    const studentId = rawUser._id || rawUser.id || rawUser.studentId;
    const regNo = rawUser.regNo;

    let studentDoc = null;
    if (studentId) {
      studentDoc = await StudentModel.findById(studentId).select(
        '_id regNo name seatNumber startTime endTime fcmToken'
      );
    } else if (regNo) {
      studentDoc = await StudentModel.findOne({ regNo }).select(
        '_id regNo name seatNumber startTime endTime fcmToken'
      );
    }

    if (!studentDoc) {
      return res.status(404).json({
        success: false,
        message: 'Student record nahi mila. Kripya dobara login karein.',
      });
    }

    const { today, currentTime, currentMinutes } = getNowTimeInfo();

    // Pehle check karein ki koi expired shift record hai to auto check-out ho jaye
    await autoCheckoutExpiredShifts(today);

    const existing = await AttendanceModel.findOne({
      student: studentDoc._id,
      date: today,
    });

    if (!existing) {
      const record = await AttendanceModel.create({
        student: studentDoc._id,
        regNo: studentDoc.regNo,
        date: today,
        checkInTime: currentTime,
      });

      // Non-blocking FCM Check-In Notification
      if (studentDoc.fcmToken) {
        sendToToken(studentDoc.fcmToken, {
          title: 'Check-In Confirmed ✅',
          body: `Welcome to New Ethics Library, ${studentDoc.name}! Seat: ${
            studentDoc.seatNumber || '—'
          } • Time: ${currentTime}`,
          data: {
            type: 'attendance_checkin',
            date: today,
          },
        }).catch((err) => console.error('Check-in push failed:', err.message));
      }

      return res.status(201).json({
        success: true,
        message: `Check-In successful at ${currentTime}`,
        type: 'check-in',
        data: record,
      });
    }

    if (!existing.checkOutTime) {
      // Agar shift khatam ho chuka ho to endTime par check-out karein
      const endMinutes = timeToMinutes(studentDoc.endTime);
      const checkOutVal =
        endMinutes !== null && currentMinutes >= endMinutes
          ? studentDoc.endTime.length === 5
            ? `${studentDoc.endTime}:00`
            : studentDoc.endTime
          : currentTime;

      existing.checkOutTime = checkOutVal;
      await existing.save();

      // Non-blocking FCM Check-Out Notification
      if (studentDoc.fcmToken) {
        sendToToken(studentDoc.fcmToken, {
          title: 'Check-Out Recorded 👋',
          body: `See you next time, ${studentDoc.name}! Checked out at ${checkOutVal}.`,
          data: {
            type: 'attendance_checkout',
            date: today,
          },
        }).catch((err) => console.error('Check-out push failed:', err.message));
      }

      return res.status(200).json({
        success: true,
        message: `Check-Out successful at ${checkOutVal}`,
        type: 'check-out',
        data: existing,
      });
    }

    return res.status(200).json({
      success: true,
      message: `Aaj ki attendance pehle hi complete hai (${existing.checkInTime} - ${existing.checkOutTime})`,
      type: 'completed',
      data: existing,
    });
  } catch (err) {
    console.error('Error in markAttendance:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal Server Error',
    });
  }
};

// Admin ke liye aaj ki (ya selected date ki) live attendance
exports.getTodayAttendance = async (req, res) => {
  try {
    const today = req.query.date || new Date().toISOString().split('T')[0];

    // Live data bhejne se pehle expired shifts ko auto check-out karein
    await autoCheckoutExpiredShifts(today);

    const records = await AttendanceModel.find({ date: today }).sort({
      updatedAt: -1,
    });

    const studentIds = records.map((r) => r.student).filter(Boolean);
    const students = await StudentModel.find({ _id: { $in: studentIds } }).select(
      'name regNo mobileNumber seatNumber shift startTime endTime photo image'
    );

    const studentMap = {};
    students.forEach((s) => {
      studentMap[String(s._id)] = s;
    });

    const formattedRecords = records.map((r) => ({
      ...r.toObject(),
      student: studentMap[String(r.student)] || { name: 'Unknown', regNo: r.regNo },
    }));

    const totalStudents = await StudentModel.countDocuments({
      isActive: { $ne: false },
    });

    const presentCount = records.length;
    const currentlyInside = records.filter((r) => !r.checkOutTime).length;
    const checkedOutCount = records.filter((r) => Boolean(r.checkOutTime)).length;

    return res.status(200).json({
      success: true,
      date: today,
      summary: {
        totalStudents,
        presentCount,
        currentlyInside,
        checkedOutCount,
        absentCount: Math.max(0, totalStudents - presentCount),
      },
      data: formattedRecords,
    });
  } catch (err) {
    console.error('Error in getTodayAttendance:', err);
    return res.status(500).json({
      success: false,
      message: err.message || 'Today attendance load karne me error aaya.',
    });
  }
};

// Admin: Wo active students jo pichhle X din (default 10) se nahi aaye hain
exports.getInactiveStudents = async (req, res) => {
  try {
    const minDays = Math.max(1, parseInt(req.query.days, 10) || 10);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const activeStudents = await StudentModel.find({
      isActive: { $ne: false },
    }).select('name regNo mobileNumber seatNumber shift startTime endTime createdAt photo image');

    const lastAttendanceList = await AttendanceModel.aggregate([
      {
        $group: {
          _id: '$student',
          lastDate: { $max: '$date' },
          totalVisits: { $sum: 1 },
        },
      },
    ]);

    const lastDateMap = {};
    lastAttendanceList.forEach((item) => {
      lastDateMap[String(item._id)] = {
        lastDate: item.lastDate,
        totalVisits: item.totalVisits,
      };
    });

    const inactiveStudents = [];

    for (const s of activeStudents) {
      const info = lastDateMap[String(s._id)];
      let referenceDate;
      let neverVisited = false;

      if (info?.lastDate) {
        referenceDate = new Date(`${info.lastDate}T00:00:00`);
      } else {
        referenceDate = new Date(s.createdAt);
        referenceDate.setHours(0, 0, 0, 0);
        neverVisited = true;
      }

      const diffMs = today - referenceDate;
      const daysAbsent = Math.floor(diffMs / (1000 * 60 * 60 * 24));

      if (daysAbsent >= minDays) {
        inactiveStudents.push({
          ...s.toObject(),
          lastPresentDate: info?.lastDate || null,
          totalVisits: info?.totalVisits || 0,
          neverVisited,
          daysAbsent,
        });
      }
    }

    inactiveStudents.sort((a, b) => b.daysAbsent - a.daysAbsent);

    return res.status(200).json({
      success: true,
      minDays,
      count: inactiveStudents.length,
      data: inactiveStudents,
    });
  } catch (err) {
    console.error('Error in getInactiveStudents:', err);
    return res.status(500).json({
      success: false,
      message: 'Inactive students list load karne me error aaya.',
    });
  }
};

exports.getAttendanceByRange = async (req, res) => {
  try {
    const { from, to } = req.query;
    const query = {};
    if (from && to) {
      query.date = { $gte: from, $lte: to };
    } else if (from) {
      query.date = { $gte: from };
    }

    const records = await AttendanceModel.find(query).sort({ date: -1, updatedAt: -1 });

    const studentIds = records.map((r) => r.student).filter(Boolean);
    const students = await StudentModel.find({ _id: { $in: studentIds } }).select(
      'name regNo seatNumber mobileNumber'
    );

    const studentMap = {};
    students.forEach((s) => {
      studentMap[String(s._id)] = s;
    });

    const data = records.map((r) => ({
      ...r.toObject(),
      student: studentMap[String(r.student)] || { name: 'Unknown', regNo: r.regNo },
    }));

    return res.status(200).json({ success: true, count: data.length, data });
  } catch (err) {
    console.error('Error in getAttendanceByRange:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getMyAttendanceHistory = async (req, res) => {
  try {
    const studentId = req.user?._id || req.user?.id;
    if (!studentId) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Student ID missing',
      });
    }

    const records = await AttendanceModel.find({ student: studentId })
      .sort({ date: -1, createdAt: -1 })
      .limit(30);

    return res.status(200).json({
      success: true,
      count: records.length,
      data: records,
    });
  } catch (err) {
    console.error('Error in getMyAttendanceHistory:', err);
    return res.status(500).json({
      success: false,
      message: 'Internal Server Error',
    });
  }
};