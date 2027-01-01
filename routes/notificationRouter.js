const express = require('express');
const router = express.Router();
const {
  saveFcmToken,
  sendToStudent,
  broadcastToAll,
  getMyNotifications,
  markAllRead,
} = require('../controllers/notificationController');

// Replace with your actual auth middleware if named differently
const { verifyToken } = require('../validator/auth');

router.post('/save-token', saveFcmToken);
router.post('/send', sendToStudent);
router.post('/broadcast', broadcastToAll);

// Student portal routes
router.get('/my', verifyToken, getMyNotifications);
router.put('/read-all', verifyToken, markAllRead);

module.exports = router;