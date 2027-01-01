const express = require('express')
require('dotenv').config()
const app = express()
const cors = require('cors')
const connectDB = require('./config/db.js')
const dns = require('dns')
dns.setServers(["0.0.0.0","1.1.1.1"])
app.use(express.json())
app.use(cors())
connectDB();
const { startFeeReminderCron } = require('./utils/feeReminderJob');
startFeeReminderCron();
app.get('/', (req, res) => {
    // console.log("running")
    res.send({ status: 200, success: true, message: "Backend Working" })
})
app.use((req, res, next) => {

    console.log("================================");
    console.log("New Request Received!");
    console.log("Method:", req.method);
    console.log("API URL:", req.originalUrl);
    console.log("Time:", new Date().toLocaleString());
    console.log("IP Address:", req.ip);
    console.log("================================");

    next();
});


const AdminRouter = require('./routes/AdminRouter.js')
const StudentRouter = require('./routes/StudentRouter.js')
const AttendanceRouter = require('./routes/AttendanceRouter.js');
app.use('/attendance', AttendanceRouter);   
app.use('/admin', AdminRouter);
app.use('/student', StudentRouter)

const PaymentRouter = require('./routes/PaymentRouter.js');
app.use('/admin/payment', PaymentRouter);

const notificationRouter = require('./routes/notificationRouter');
app.use('/notifications', notificationRouter);

const PORT = process.env.PORT || 5000
app.listen(PORT, () => {
    console.log(`Server Running on ${PORT}`)
})