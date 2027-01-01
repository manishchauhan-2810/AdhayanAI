import "dotenv/config";
import express from "express";
import http from "node:http";
import { Server } from "socket.io";
import cors from "cors";
import connectDB from "./config/db.js";
import teacherRoutes from "./routes/teacherRoutes.js";
import studentRoutes from "./routes/studentRoutes.js";
import classroomRoutes from "./routes/classroomRoutes.js";
import announcementRoutes from "./routes/announcementRoutes.js";
import noteRoutes from "./routes/noteRoutes.js";
import questionBankRoutes from "./routes/questionBankRoutes.js";
import doubtRoutes from "./routes/doubtRoutes.js";
import ragRoutes from "./routes/ragRoutes.js";
import { mountAssessments } from "./routes/assessments.js";
import { authMiddleware, authenticatedUser } from "./middleware/authMiddleware.js";
import { errors, requireClass } from "./middleware/access.js";
import { startIndexer } from "./rag/indexing.js";

if (!process.env.MONGODB_URI || !process.env.JWT_SECRET || process.env.JWT_SECRET === "replace-me") {
  throw new Error("Set MONGODB_URI and a private JWT_SECRET in Backend/.env first.");
}
await connectDB();
const app = express();
const server = http.createServer(app);
const origin = (process.env.CLIENT_ORIGINS || "http://localhost:5173,http://localhost:5174")
  .split(",").map(s => s.trim().replace(/\/$/, ""));
const io = new Server(server, { cors: { origin } });
io.use(async (socket, next) => {
  try {
    socket.data.user = await authenticatedUser(socket.handshake.auth?.token);
    next();
  } catch { next(new Error("Please sign in.")); }
});
io.on("connection", socket => {
  socket.on("join_class", async value => {
    try {
      const classId = await requireClass(socket.data.user, value);
      await socket.join(classId);
      io.to(classId).emit("active_users_update", { count: io.sockets.adapter.rooms.get(classId)?.size || 0 });
    } catch { socket.emit("error", { message: "Access denied." }); }
  });
  socket.on("leave_class", value => {
    if (typeof value === "string") socket.leave(value);
  });
});
app.set("io", io);
app.use(cors({ origin }));
app.use(express.json({ limit: "512kb" }));
app.get("/", (req, res) => res.json({ service: "Adhyayan.ai", status: "ok" }));
app.use("/api/teacher", teacherRoutes);
app.use("/api/student", studentRoutes);
app.use("/api", authMiddleware);
app.use("/api/classroom", classroomRoutes);
app.use("/api/notes", noteRoutes);
app.use("/api/announcement", announcementRoutes);
app.use("/api/question-bank", questionBankRoutes);
app.use("/api/doubts", doubtRoutes);
app.use("/api/rag", ragRoutes);
mountAssessments(app);
app.use(errors);
startIndexer();
const port = Number(process.env.PORT || 5000);
server.listen(port, () => console.log("Adhyayan.ai API listening on", server.address().port));
export { app, server, io };
