const express = require('express');
const Router = express.Router();
const {
  recordPayment,
  getExpiringPlans,
  editPayment,
  sendFeeReminders,
} = require('../controllers/PaymentController.js');
const { verifyToken } = require('../validator/auth.js');

Router.post('/record', verifyToken, recordPayment);
Router.get('/expiring', verifyToken, getExpiringPlans);
Router.put('/edit/:studentId', verifyToken, editPayment);
Router.post('/send-reminders', verifyToken, sendFeeReminders);

module.exports = Router;