exports.studentForm = (req, res, next) => {
    try {
        const {
            name,
            fatherName,
            address,
            mobileNumber,
            mail,
            DOB,
            seatNumber,
            shift
        } = req.body

        if (!name || !fatherName || !address || !mobileNumber || !mail || !DOB || !seatNumber || !shift) {

            return res.send({ status: 400, success: false, message: "Fill All Fields " })
        }

        next()

    } catch (e) {
        res.send({
            status: 500, success: false, message: "Form validation error",
        })
    }
}