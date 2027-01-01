const mongoose = require('mongoose')
require('dotenv').config()

const ConnectDb = async () => {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        console.log("----------------Mongoose Connent-------------")
    } catch (e) {
        console.log("DB ERROR ->", e)
        process.exit(1)
    }
}
module.exports = ConnectDb