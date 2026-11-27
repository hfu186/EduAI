const mongoose = require("mongoose");
const mailSender = require("../utils/mailSender");
const otpTemplate = require("../mail/templates/emailVerificationTemplate");

const OTP_TTL_SECONDS = 180;

const OTPSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
  },
  otp: {
    type: String,
    required: true,
  },
  createdAt: { type: Date, default: Date.now, expires: OTP_TTL_SECONDS },
});

async function sendVerificationEmail(email, otp) {
  try {
    await mailSender(
      email,
      "Verification Email from EduSpace",
      otpTemplate(otp)
    );
    console.log("Email sent successfully to - ", email);
  } catch (error) {
    console.log("Error while sending mail (mailSender) - ", email, error);
    throw error; 
  }
}

OTPSchema.pre("save", async function (next) {
  try {
    if (this.isNew) {
       sendVerificationEmail(this.email, this.otp);
    }
    next();
  } catch (error) {
    next(error);
  }
});

module.exports = mongoose.model("OTP", OTPSchema);