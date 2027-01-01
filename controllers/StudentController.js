const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const StudentModel = require('../models/StudentModel.js')

exports.login = async (req, res) => {
  try {
    const { mail, password } = req.body;

    // Find student
    const student = await StudentModel.findOne({ $or: [{ mail: mail }, { mobileNumber: mail }] });

    if (!student) {
      return res.status(404).json({
        success: false,
        message: "Student not found"
      });
    }

    // Compare password
    const isMatch = await bcrypt.compare(
      password,
      student.password
    );

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid password"
      });
    }

    // Generate JWT Token
    const token = jwt.sign(
      {
        id: student._id,
        mail: student.mail
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "7d"
      }
    );

    return res.status(200).json({
      success: true,
      message: "Login successful",
      token: token,
      student: {
        id: student._id,
        name: student.name,
        mail: student.mail,
        number: student.mobileNumber
      }
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};
exports.me = async (req, res) => {
  try {
    const student = await StudentModel.findById(req.user.id).select("-password").populate('seat', 'seatNumber section isAC')
      .lean();
    if (!student) {
      return res.status(404).json({ success: false, message: "Student not found" });
    }

    return res.status(200).json({
      success: true,
      student: student,
    });
  } catch (error) {
    // console.log(e)
    return res.status(500).json({ success: false, message: error.message });
  }
};

// exports.profile
