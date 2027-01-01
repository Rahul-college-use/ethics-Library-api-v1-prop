const express = require('express')
const StudentModel = require('../models/StudentModel.js')
const bcrypt = require("bcryptjs");
const CounterModel = require('../models/CounterModel');
const SeatModel = require('../models/SeatModel.js');
const AttendanceModel = require('../models/AttendanceModel.js');

const cunnertYear = new Date().getFullYear()

exports.createStudent = async (req, res) => {
  try {
    const {
      name,
      fatherName,
      address,
      mobileNumber,
      mail,
      DOB,
      seatNumber,
      shift,
      startTime,
      endTime
    } = req.body;

    // 1. Basic validation
    if (!name || !mobileNumber || !mail || !DOB || !seatNumber || !startTime || !endTime) {
      return res.status(400).json({
        success: false,
        message: "Saare required fields bharna zaroori hai"
      });
    }

    const alreadyExists = await StudentModel.findOne({
      $or: [{ mobileNumber }, { mail: mail.toLowerCase() }]
    });

    if (alreadyExists) {
      return res.status(409).json({
        success: false,
        message: "Student with this mobile number or email already exists"
      });
    }

    const normalizedSeatNo = seatNumber.trim().toUpperCase();
    const seatDoc = await SeatModel.findOne({
      seatNumber: normalizedSeatNo,
      status: "active"
    });

    if (!seatDoc) {
      return res.status(404).json({
        success: false,
        message: `Seat ${normalizedSeatNo} available nahi hai ya maintenance me hai`
      });
    }

    const conflictStudent = await StudentModel.findOne({
      seatNumber: normalizedSeatNo,
      isActive: true,
      startTime: { $lt: endTime },
      endTime: { $gt: startTime }
    });

    if (conflictStudent) {
      return res.status(409).json({
        success: false,
        message: `Seat ${normalizedSeatNo} pehle se booked hai (${conflictStudent.startTime} - ${conflictStudent.endTime})`
      });
    }

    const cleanName = name.trim();
    const birthYear = new Date(DOB).getFullYear();
    const defaultPassword =
      cleanName.charAt(0).toUpperCase() +
      cleanName.substring(1, 4).toLowerCase() +
      birthYear +
      "@";

    const hashedPass = await bcrypt.hash(defaultPassword, 10);

    const currentYear = new Date().getFullYear();
    const counter = await CounterModel.findOneAndUpdate(
      { id: `student_reg_${currentYear}` },
      { $inc: { seq: 1 } },
      { returnDocument: 'after', upsert: true }
    );
    const serial = String(counter.seq).padStart(4, "0");
    const regNo = `NEL-${currentYear}-${serial}`;

    const student = new StudentModel({
      regNo,
      name: cleanName,
      fatherName,
      address,
      mobileNumber,
      mail: mail.toLowerCase(),
      DOB,
      password: hashedPass,
      isDefaultPassword: true,
      seat: seatDoc._id,
      seatNumber: seatDoc.seatNumber,
      shift: shift || "custom",
      startTime,
      endTime
    });

    const saved = await student.save();

    const studentData = saved.toObject();
    delete studentData.password;

    return res.status(201).json({
      success: true,
      message: "Student saved successfully",
      data: studentData,
      defaultPassword
    });
  } catch (e) {
    console.error("Actual Error in createStudent:", e);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error"
    });
  }
};

exports.deleteStudent = async (req, res) => {
  try {
    const studentId = req.params.id;
    const isObjectId = /^[0-9a-fA-F]{24}$/.test(studentId);
    const query = isObjectId ? { _id: studentId } : { regNo: studentId };

    // 1. Student ko delete karne ki jagah inactive mark karein
    const student = await StudentModel.findOneAndUpdate(
      query,
      { $set: { isActive: false, seatNumber: null, seat: null } },
      { new: true }
    );

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found',
      });
    }

    // 2. Agar SeatModel me flag ho to seat free karein
    if (student.seat) {
      await SeatModel.findByIdAndUpdate(student.seat, {
        $set: { isBooked: false, student: null },
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Student deactivated and seat freed. Attendance history safe hai.',
      data: student,
    });
  } catch (e) {
    console.error('Error in deleteStudent:', e);
    return res.status(500).json({
      success: false,
      message: 'Internal Server Error',
    });
  }
};

exports.getAll = async (req, res) => {
  try {
    const data = await StudentModel.find()
    return res.send({ status: 200, success: true, message: "Get All Student Data  ", data: data })
  } catch (e) {
    return res.send({ status: 500, success: false, message: "Internal Server Error ", error: e })
  }
}

exports.seedSeats = async (req, res) => {
  try {
    const { section, prefix = "", start, end } = req.body;

    // 1. Required fields check
    if (!section || start === undefined || end === undefined) {
      return res.status(400).json({
        success: false,
        message: "section, start, aur end dena zaroori hai",
      });
    }

    // 2. Section enum validation
    const validSections = ["Hall", "Room 1", "Room 2", "Room 3", "Room 4"];
    if (!validSections.includes(section)) {
      return res.status(400).json({
        success: false,
        message: `Invalid section. Sirf inme se ek choose karein: ${validSections.join(", ")}`,
      });
    }

    // 3. Start aur End number validation
    const startNum = Number(start);
    const endNum = Number(end);
    if (isNaN(startNum) || isNaN(endNum) || startNum < 1 || endNum < startNum) {
      return res.status(400).json({
        success: false,
        message: "Valid start aur end number daalein (e.g., start: 1, end: 30)",
      });
    }

    // 4. Seats array generate karo
    const cleanPrefix = prefix.trim().toUpperCase();
    const seats = [];
    for (let i = startNum; i <= endNum; i++) {
      // Agar prefix "A-" hai to "A-1", agar khaali "" hai to "1"
      const seatNumber = cleanPrefix ? `${cleanPrefix}${i}` : String(i);
      seats.push({
        seatNumber,
        section,
        status: "active",
      });
    }

    // 5. DB me insert karo (duplicates skip karke)
    const inserted = await SeatModel.insertMany(seats, { ordered: false });

    return res.status(201).json({
      success: true,
      message: `${inserted.length} seats successfully add ho gayin`,
      addedCount: inserted.length,
      section,
      range: `${seats[0].seatNumber} to ${seats[seats.length - 1].seatNumber}`,
    });
  } catch (e) {
    if (e.code === 11000) {
      const addedCount = e.insertedDocs ? e.insertedDocs.length : 0;
      return res.status(200).json({
        success: true,
        message: `${addedCount} nayi seats add ho gayin (duplicates skip kar diye gaye)`,
        addedCount,
      });
    }

    console.error("Error in seedSeats:", e);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

exports.getVacantSeats = async (req, res) => {
  try {
    const { startTime, endTime, section } = req.query;

    // 1. Required query params check
    if (!startTime || !endTime) {
      return res.status(400).json({
        success: false,
        message: "startTime aur endTime dena zaroori hai",
      });
    }

    // 2. Active seats filter (agar section bheja hai to sirf us section ki seats)
    const seatFilter = { status: "active" };
    if (section) {
      seatFilter.section = section;
    }

    const allSeats = await SeatModel.find(seatFilter)
      .select("seatNumber section status -_id")
      .sort({ seatNumber: 1 })
      .lean();

    // 3. Wo active students dhundo jinka time is slot se overlap kar raha hai
    const bookedStudents = await StudentModel.find({
      isActive: true,
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    })
      .select("seatNumber -_id")
      .lean();

    // Fast lookup ke liye Set me daalo
    const bookedSeatSet = new Set(bookedStudents.map((s) => s.seatNumber));

    // 4. Vacant aur Booked seats alag karo
    const vacantSeats = allSeats.filter((seat) => !bookedSeatSet.has(seat.seatNumber));
    const bookedSeats = allSeats.filter((seat) => bookedSeatSet.has(seat.seatNumber));

    return res.status(200).json({
      success: true,
      total: allSeats.length,
      vacantCount: vacantSeats.length,
      bookedCount: bookedSeats.length,
      vacantSeats,
      bookedSeats,
    });
  } catch (error) {
    console.error("Error in getVacantSeats:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};