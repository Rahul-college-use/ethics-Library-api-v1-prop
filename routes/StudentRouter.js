const express = require('express')
const Router = express.Router()
const { login, me } = require('../controllers/StudentController.js')
const { verifyToken } = require('../validator/auth.js')
const { getMyAttendanceHistory } = require('../controllers/AttendanceController.js')

Router.get('/test', (req, res) => {
  console.log("hello")
})
Router.post('/login', login);
Router.get('/profile', verifyToken, me);

Router.get('/attendance/history', verifyToken, getMyAttendanceHistory);

module.exports = Router
