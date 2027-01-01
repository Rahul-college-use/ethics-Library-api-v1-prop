const StudentModel = require('../models/StudentModel');
const NotificationModel = require('../models/NotificationModel');
const { sendToToken, sendToMultipleTokens } = require('../utils/sendNotification');

// POST /api/notifications/save-token
exports.saveFcmToken = async (req, res) => {
  try {
    const { token, studentId } = req.body;
    const targetId = studentId || req.user?._id || req.user?.id;

    if (!token || !targetId) {
      return res.status(400).json({
        success: false,
        message: 'token aur studentId dono required hain.',
      });
    }

    await StudentModel.findByIdAndUpdate(targetId, { fcmToken: token });

    return res.status(200).json({
      success: true,
      message: 'FCM token saved successfully.',
    });
  } catch (err) {
    console.error('Error in saveFcmToken:', err);
    return res.status(500).json({
      success: false,
      message: 'FCM token save karne me error aaya.',
    });
  }
};

// POST /api/notifications/send (Single Student)
exports.sendToStudent = async (req, res) => {
  try {
    const { studentId, title, body, type = 'general' } = req.body;

    if (!studentId || !title || !body) {
      return res.status(400).json({
        success: false,
        message: 'studentId, title, aur body required hain.',
      });
    }

    // 1. Save in MongoDB (taaki offline student ko bhi box me dikhe)
    await NotificationModel.create({
      student: studentId,
      title,
      body,
      type,
    });

    // 2. Push via FCM if token exists
    const student = await StudentModel.findById(studentId).select('fcmToken');
    if (student?.fcmToken) {
      await sendToToken(student.fcmToken, {
        title,
        body,
        data: { type },
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Notification sent & saved successfully.',
    });
  } catch (err) {
    console.error('Error in sendToStudent:', err);
    return res.status(500).json({
      success: false,
      message: 'Notification send karne me error aaya.',
    });
  }
};

// POST /api/notifications/broadcast (All Active Students)
exports.broadcastToAll = async (req, res) => {
  try {
    const { title, body } = req.body;

    if (!title || !body) {
      return res.status(400).json({
        success: false,
        message: 'title aur body required hain.',
      });
    }

    // 1. Save ONE broadcast document in MongoDB (student: null = visible to all)
    await NotificationModel.create({
      student: null,
      title: title.trim(),
      body: body.trim(),
      type: 'broadcast',
    });

    // 2. Collect all active FCM tokens
    const students = await StudentModel.find({
      isActive: { $ne: false },
      fcmToken: { $ne: null },
    }).select('fcmToken');

    const tokens = students.map((s) => s.fcmToken).filter(Boolean);

    let sentCount = 0;
    let failureCount = 0;

    if (tokens.length > 0) {
      const result = await sendToMultipleTokens(tokens, {
        title: title.trim(),
        body: body.trim(),
        data: { type: 'broadcast' },
      });
      sentCount = result.successCount ?? result.sentCount ?? 0;
      failureCount = result.failureCount ?? 0;
    }

    return res.status(200).json({
      success: true,
      message: `Sent to ${sentCount} student${sentCount === 1 ? '' : 's'} (${failureCount} failed).`,
      sentCount,
      failureCount,
    });
  } catch (err) {
    console.error('Error in broadcastToAll:', err);
    return res.status(500).json({
      success: false,
      message: 'Broadcast karne me error aaya.',
    });
  }
};

// GET /api/notifications/my (Student Portal Notification Box)
exports.getMyNotifications = async (req, res) => {
  try {
    const studentId = req.user?._id || req.user?.id || req.student?._id;
    if (!studentId) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Student ID missing.',
      });
    }

    const notifications = await NotificationModel.find({
      $or: [{ student: null }, { student: studentId }],
    })
      .sort({ createdAt: -1 })
      .limit(30);

    const data = notifications.map((n) => ({
      _id: n._id,
      title: n.title,
      body: n.body,
      type: n.type,
      createdAt: n.createdAt,
      read: n.readBy.some((id) => String(id) === String(studentId)),
    }));

    return res.status(200).json({
      success: true,
      count: data.length,
      data,
    });
  } catch (err) {
    console.error('Error in getMyNotifications:', err);
    return res.status(500).json({
      success: false,
      message: 'Notifications load karne me error aaya.',
    });
  }
};

// PUT /api/notifications/read-all
exports.markAllRead = async (req, res) => {
  try {
    const studentId = req.user?._id || req.user?.id || req.student?._id;
    if (!studentId) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Student ID missing.',
      });
    }

    await NotificationModel.updateMany(
      {
        $or: [{ student: null }, { student: studentId }],
        readBy: { $ne: studentId },
      },
      {
        $addToSet: { readBy: studentId },
      }
    );

    return res.status(200).json({
      success: true,
      message: 'All notifications marked as read.',
    });
  } catch (err) {
    console.error('Error in markAllRead:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to mark notifications as read.',
    });
  }
};