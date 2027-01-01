const mongoose = require('mongoose')

const StudentSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    fatherName: {
        type: String,
        required: true,
        trim: true
    },
    address: {
        type: String,
        required: true,
        trim: true
    },
    mobileNumber: {
        type: String,
        required: true,
        trim: true,
        unique: true
    },
    mail: {
        type: String,
        required: true,
        trim: true,
        unique: true
    },
    DOB: {
        type: String,
        required: true,
        trim: true
    },
    password: {
        type: String,
        required: true
    },
    seat: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SeatModel',
        required: true
    },
    startTime: {
        type: String, // 24-hour format: "08:00"
        required: true,
        trim: true
    },
    endTime: {
        type: String, // 24-hour format: "14:00"
        required: true,
        trim: true
    },
    seatNumber: {
        type: String, // e.g., "A-12" ya "15"
        required: true,
        trim: true
    },
    shift: {
        type: String,
        enum: [
            'morning',
            'midDay',
            'evening',
            'dayExtended',
            'lateExtended',
            'fullDay',
            'custom'
        ],
        default: 'morning'
    },
    isActive: {
        type: Boolean,
        default: true // membership khatam hone par admin ise false kar sakta hai
    },
    regNo: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        uppercase: true // hamesha capital me save hoga (e.g. LIB-2026-0001)
    },
    planDurationMonths: { type: Number, default: 1 }, // 1, 3, 6, 12 months
    monthlyFee: { type: Number, default: 0 },
    paymentStatus: {
        type: String,
        enum: ['paid', 'pending', 'overdue'],
        default: 'pending',
    },
    lastPaymentDate: { type: Date, default: null },
    planValidTill: { type: Date, default: null }, // Is date se expiry countdown chalega
    fcmToken: {
        type: String,
        default: null,
    },
    role:{
        type:String,
        enum:['admin','student'],
        default:'student'
    }
}, { timestamps: true })

module.exports = mongoose.model('StudentModel', StudentSchema)