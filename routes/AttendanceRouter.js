const express = require('express');
const Router = express.Router();
const { getQrCode, markAttendance, getTodayAttendance, getInactiveStudents, getAttendanceByRange, getMyAttendanceHistory } = require('../controllers/AttendanceController.js');
// Apna student JWT verify middleware yahan import kar lena
const { verifyToken } = require('../validator/auth.js');

Router.get('/qr', getQrCode);

// Agar auth middleware ka naam alag hai to verifyStudent ko usse replace kar dena
Router.post('/mark',  verifyToken,  markAttendance);
Router.get('/today', verifyToken,getTodayAttendance);
Router.get('/inactive', verifyToken, getInactiveStudents);
Router.get('/range', verifyToken, getAttendanceByRange);
Router.get('/attendance/history', verifyToken, getMyAttendanceHistory);

module.exports = Router;