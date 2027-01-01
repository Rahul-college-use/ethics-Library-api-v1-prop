const express = require('express')
const Router = express.Router()
const { createStudent, deleteStudent, getAll, seedSeats, getVacantSeats } = require('../controllers/AdminController.js')
const { studentForm } = require('../validator/Valid.js')
const jwt = require('jsonwebtoken');

Router.post('/login', (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({
            success: false,
            message: 'Email aur password dono zaroori hain',
        });
    }

    const adminEmail = process.env.ADMIN_EMAIL || 'rahul@gmail.com';
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin123@';

    if (email === adminEmail && password === adminPassword) {
        const token = jwt.sign(
            { role: 'admin', email },
            process.env.JWT_SECRET || 'your_secret_key',
            { expiresIn: '1d' }
        );

        return res.status(200).json({
            success: true,
            message: 'Admin login successful',
            token,
            role: 'admin',
        });
    }

    return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
    });
});

//Get All student Data  
Router.get('/getAll', getAll)

//student create
Router.post('/create', studentForm, createStudent)

//student Delete
Router.delete('/delete/:id', deleteStudent)


//Student Edit
Router.get('/', (req, res) => {
    res.send({ status: 200, success: true, message: "admin Router Working" })

})

//seed seat
Router.post('/seedSeat', seedSeats)

Router.get('/vacant', getVacantSeats)




module.exports = Router;
