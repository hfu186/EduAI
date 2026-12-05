const jwt = require("jsonwebtoken");
require('dotenv').config();
const User = require("../models/user");

exports.auth = async (req, res, next) => {
    try {
        const token =
            req.body?.token ||
            req.cookies?.token ||
            req.header("Authorization")?.replace("Bearer ", "");

        if (!token) {
            return res.status(401).json({
                success: false,
                code: "TOKEN_MISSING",
                message: "Authentication token is missing"
            });
        }

        let decoded;

        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET);
        } catch (error) {
            if (error.name === "TokenExpiredError") {
                return res.status(401).json({
                    success: false,
                    code: "TOKEN_EXPIRED",
                    message: "Your session has expired. Please login again."
                });
            }

            if (error.name === "JsonWebTokenError") {
                return res.status(401).json({
                    success: false,
                    code: "INVALID_TOKEN",
                    message: "Invalid authentication token"
                });
            }

            throw error;
        }

        const user = await User.findById(decoded.id)
            .select("_id email accountType status");

        if (!user) {
            return res.status(401).json({
                success: false,
                code: "USER_NOT_FOUND",
                message: "User does not exist"
            });
        }

        if (user.status === "suspended") {
            return res.status(403).json({
                success: false,
                code: "ACCOUNT_SUSPENDED",
                message: "This account has been suspended."
            });
        }

        req.user = user;
        next();

    } catch (error) {
        console.error("Error while token validating:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error while validating token"
        });
    }
};

exports.isStudent = (req, res, next) => {
    try {
        if (req.user?.accountType != 'Student') {
            return res.status(403).json({
                success: false,
                messgae: 'This Page is protected only for student'
            })
        }
        next();
    }
    catch (error) {
        console.log('Error while cheching user validity with student accountType');
        console.log(error);
        return res.status(500).json({
            success: false,
            error: error.message,
            messgae: 'Error while cheching user validity with student accountType'
        })
    }
}

exports.isInstructor = (req, res, next) => {
    try {
        if (req.user?.accountType != 'Instructor') {
            return res.status(403).json({
                success: false,
                messgae: 'This Page is protected only for Instructor'
            })
        }
        next();
    }
    catch (error) {
        console.log('Error while cheching user validity with Instructor accountType');
        console.log(error);
        return res.status(500).json({
            success: false,
            error: error.message,
            messgae: 'Error while cheching user validity with Instructor accountType'
        })
    }
}
exports.isAdmin = (req, res, next) => {
    try {
        // console.log('User data -> ', req.user)
        if (req.user.accountType != 'Admin') {
            return res.status(403).json({
                success: false,
                messgae: 'This Page is protected only for Admin'
            })
        }
        // go to next middleware
        next();
    }
    catch (error) {
        console.log('Error while cheching user validity with Admin accountType');
        console.log(error);
        return res.status(500).json({
            success: false,
            error: error.message,
            messgae: 'Error while cheching user validity with Admin accountType'
        })
    }
}


