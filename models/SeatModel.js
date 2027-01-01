const mongoose = require('mongoose');

const SeatSchema = new mongoose.Schema({
    seatNumber: {
        type: String, // e.g., "A-1", "A-2", "101"
        required: true,
        unique: true,
        trim: true,
        uppercase: true
    },
    section: {
        type: String,
        enum: ['Hall', 'Room 1', 'Room 2', 'Room 3', 'Room 4'],
        trim: true,
        required: true // spelling fix
    },
    status: {
        type: String,
        enum: ['active', 'maintenance'],
        default: 'active'
    }
}, { timestamps: true });

module.exports = mongoose.model('SeatModel', SeatSchema);