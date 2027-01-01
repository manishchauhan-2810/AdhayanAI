import mongoose from "mongoose";
import Classroom from "../models/Classroom.js";
import Note from "../models/Note.js";

export function fail(status, message) {
  throw Object.assign(new Error(message), { status, expose: true });
}

export function id(value) {
  if (!mongoose.isObjectIdOrHexString(value)) fail(400, "Invalid identifier.");
  return String(value).toLowerCase();
}

export async function requireClass(user, classroomId, teacherOnly = false) {
  const key = id(classroomId);
  if (teacherOnly && user.role !== "teacher") fail(403, "Teacher access required.");
  const field = user.role === "teacher" ? "teacherId" : "students";
  if (!await Classroom.exists({ _id: key, [field]: user._id })) {
    fail(403, "You do not have access to this classroom.");
  }
  return key;
}

export async function requireNote(user, noteId, teacherOnly = false, field = "_id") {
  const note = await Note.findOne({ [field]: id(noteId) });
  if (!note) fail(404, "Note not found.");
  await requireClass(user, note.classroomId, teacherOnly);
  return note;
}

export function errors(err, req, res, next) {
  if (res.headersSent) return next(err);
  let status = err.status || 500;
  let message = err.expose ? err.message : "Unable to complete the request.";
  if (err.name === "MulterError") {
    status = 400;
    message = "Upload a single PDF up to 10 MB.";
  } else if (["ValidationError", "CastError", "ZodError"].includes(err.name)) {
    status = 400;
    message = "Invalid input. Check the required fields and try again.";
  } else if (err.code === 11000) {
    status = 409;
    message = "That record already exists.";
  }
  if (status >= 500) console.error(req.method, req.path, err.name, status);
  res.status(status).json({ error: message, message });
}
