require("dotenv").config();
const express = require("express");
const app = express();
const fileUpload = require("express-fileupload");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const path = require("path");

const { connectDB } = require("./config/database");
const { cloudinaryConnect } = require("./config/cloudinary");
const { globalLimiter, aiServiceLimiter } = require("./middleware/rateLimit.js");
const userRoutes = require("./routes/user");
const profileRoutes = require("./routes/profile");
const paymentRoutes = require("./routes/payments");
const quizRoutes = require("./routes/quiz");
const courseRoutes = require("./routes/course.js");
const sectionRoutes = require("./routes/section");
const subSectionRoutes = require("./routes/subSection");
const submissionRoutes = require("./routes/submission");
const chatbotRoutes = require("./routes/chatbot");
const adminRoutes = require("./routes/Admin/admin.route");
const notificationRoutes = require("./routes/notifications");
const chatRoutes = require("./routes/chat");
const messageRoutes = require("./routes/message");
const highlightRoutes = require("./routes/highlight");
const slideAssetAccess = require("./middleware/slideAssetAccess");

app.set("trust proxy", 1);
app.use(cors());
app.use(cookieParser());
app.use("/api/uploads/slides", slideAssetAccess);
app.use("/api/uploads", express.static(path.join(__dirname, "uploads")));
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf.toString("utf8");
    },
  })
);
// app.use("/api", globalLimiter);
app.use(
  fileUpload({
    useTempFiles: true,
    tempFileDir: "/tmp",
  })
);

app.use("/api/chat", chatRoutes);
app.use("/api/message", messageRoutes);
app.use("/api/auth", userRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/submission", submissionRoutes);
app.use("/api/section", sectionRoutes);
app.use("/api/subsection", subSectionRoutes);
app.use("/api/quiz", quizRoutes);
app.use("/api/course", courseRoutes);
app.use("/api/chatbot", aiServiceLimiter, chatbotRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/highlight", highlightRoutes);
app.get("/api/health", (req, res) => {
  res.send("LMS Backend is running");
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CLIENT_URL || "http://localhost:5173", credentials: true },
});

app.set("io", io);

io.use((socket, next) => {
  try {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace("Bearer ", "");
    if (!token) return next(new Error("Token is missing"));
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    socket.user = decoded;
    next();
  } catch (err) {
    next(new Error("Invalid token"));
  }
});

require("./utils/chatSocket.js")(io);
const PORT = process.env.PORT || 5000;

(async () => {
  try {
    await connectDB();
    cloudinaryConnect();

    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
})();