const AttendanceModel = require('../models/AttendanceModel.js');
const StudentModel = require('../models/StudentModel.js');
const { sendToToken } = require('../utils/sendNotification');

const LIBRARY_QR_CODE = process.env.ATTENDANCE_QR_CODE || 'NEL-LIBRARY-GATE-2026';
const TIME_ZONE = 'Asia/Kolkata';

// Helper: Current IST date ("YYYY-MM-DD"), 24h time ("HH:mm:ss"), aur minutes
function getNowTimeInfo() {
  const now = new Date();

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now); // "YYYY-MM-DD" in IST

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const hh = Number(parts.find((p) => p.type === 'hour')?.value || 0);
  const mm = Number(parts.find((p) => p.type === 'minute')?.value || 0);
  const ss = Number(parts.find((p) => p.type === 'second')?.value || 0);

  const currentTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;

  return {
    now,
    today,
    currentTime,
    currentMinutes: hh * 60 + mm,
  };
}

// Helper: "HH:mm" ya "HH:mm:ss" string ko minutes me convert kare
function timeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

// Helper: Expired shifts ko auto check-out kare (IST day comparison)
async function autoCheckoutExpiredShifts(targetDate) {
  const { today, currentMinutes } = getNowTimeInfo();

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
              body: `Hi ${student.name || 'Student'}, your shift ended (${formattedEnd} IST) and auto check-out was marked.`,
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
  const { today, currentTime } = getNowTimeInfo();
  return res.status(200).json({
    success: true,
    qrCode: LIBRARY_QR_CODE,
    libraryName: 'NEL Library',
    timezone: TIME_ZONE,
    syncedAtIST: `${today} ${currentTime}`,
  });
};

exports.markAttendance = async (req, res) => {
  try {
    const { qrCode } = req.body;
    const rawUser = req.student || req.user;

    if (!rawUser) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Student login is required.',
      });
    }

    if (!qrCode || qrCode.trim() !== LIBRARY_QR_CODE) {
      return res.status(400).json({
        success: false,
        message: 'Invalid QR Code! Please scan only the library gate QR code.',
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
        message: 'Student record not found. Please log in again.',
      });
    }

    const { today, currentTime, currentMinutes } = getNowTimeInfo();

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

      if (studentDoc.fcmToken) {
        sendToToken(studentDoc.fcmToken, {
          title: 'Check-In Confirmed',
          body: `Welcome to New Ethics Library, ${studentDoc.name}! Seat: ${
            studentDoc.seatNumber || '—'
          } • Time: ${currentTime} IST`,
          data: {
            type: 'attendance_checkin',
            date: today,
          },
        }).catch((err) => console.error('Check-in push failed:', err.message));
      }

      return res.status(201).json({
        success: true,
        message: `Check-In successful at ${currentTime} IST`,
        type: 'check-in',
        data: record,
      });
    }

    if (!existing.checkOutTime) {
      const endMinutes = timeToMinutes(studentDoc.endTime);
      const checkOutVal =
        endMinutes !== null && currentMinutes >= endMinutes
          ? studentDoc.endTime.length === 5
            ? `${studentDoc.endTime}:00`
            : studentDoc.endTime
          : currentTime;

      existing.checkOutTime = checkOutVal;
      await existing.save();

      if (studentDoc.fcmToken) {
        sendToToken(studentDoc.fcmToken, {
          title: 'Check-Out Recorded',
          body: `See you next time, ${studentDoc.name}! Checked out at ${checkOutVal} IST.`,
          data: {
            type: 'attendance_checkout',
            date: today,
          },
        }).catch((err) => console.error('Check-out push failed:', err.message));
      }

      return res.status(200).json({
        success: true,
        message: `Check-Out successful at ${checkOutVal} IST`,
        type: 'check-out',
        data: existing,
      });
    }

    return res.status(200).json({
      success: true,
      message: `Today's attendance is already completed (${existing.checkInTime} - ${existing.checkOutTime} IST)`,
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

exports.getTodayAttendance = async (req, res) => {
  try {
    const { today } = getNowTimeInfo();
    const targetDate = req.query.date || today;

    await autoCheckoutExpiredShifts(targetDate);

    const records = await AttendanceModel.find({ date: targetDate }).sort({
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
      date: targetDate,
      timezone: TIME_ZONE,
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
      message: err.message || 'Failed to load today attendance.',
    });
  }
};

exports.getInactiveStudents = async (req, res) => {
  try {
    const minDays = Math.max(1, parseInt(req.query.days, 10) || 10);
    const { today: todayIST } = getNowTimeInfo();
    const [ty, tm, td] = todayIST.split('-').map(Number);
    const todayUtcMidnight = Date.UTC(ty, tm - 1, td);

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
      let refUtcMidnight;
      let neverVisited = false;

      if (info?.lastDate && /^\d{4}-\d{2}-\d{2}$/.test(info.lastDate)) {
        const [ly, lm, ld] = info.lastDate.split('-').map(Number);
        refUtcMidnight = Date.UTC(ly, lm - 1, ld);
      } else {
        const createdIST = new Intl.DateTimeFormat('en-CA', {
          timeZone: TIME_ZONE,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(s.createdAt));
        const [cy, cm, cd] = createdIST.split('-').map(Number);
        refUtcMidnight = Date.UTC(cy, cm - 1, cd);
        neverVisited = true;
      }

      const daysAbsent = Math.floor((todayUtcMidnight - refUtcMidnight) / (1000 * 60 * 60 * 24));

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
      timezone: TIME_ZONE,
      count: inactiveStudents.length,
      data: inactiveStudents,
    });
  } catch (err) {
    console.error('Error in getInactiveStudents:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to load inactive students list.',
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