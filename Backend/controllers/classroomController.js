import Classroom from "../models/Classroom.js";
import Note from "../models/Note.js";
import { fail, requireClass } from "../middleware/access.js";
import { removeNote } from "./noteController.js";

export async function createClassroom(req, res) {
  const name = typeof req.body?.name === "string" && req.body.name.trim();
  if (!name || name.length > 120) fail(400, "Enter a valid classroom name.");
  const subject = typeof req.body.subject === "string" ? req.body.subject.trim().slice(0,120) : "";
  const color = /^bg-gradient-to-br from-[a-z]+-500 to-[a-z]+-700$/.test(req.body.color) ? req.body.color : undefined;
  const classroom = await Classroom.create({ name, subject, color, teacherId: req.user._id });
  res.status(201).json({ classroom, message: "Classroom created." });
}

export async function joinClassroom(req, res) {
  const classCode = typeof req.body?.classCode === "string" && req.body.classCode.trim().toUpperCase();
  if (!classCode) fail(400, "Enter a class code.");
  const classroom = await Classroom.findOneAndUpdate({ classCode, students: { $ne: req.user._id } },
    { $addToSet: { students: req.user._id } }, { new: true }).select("-students").populate("teacherId", "name");
  if (!classroom) fail(400, "Invalid class code or already enrolled.");
  res.json({ classroom, message: "Joined classroom." });
}

export async function getClassrooms(req, res) {
  const classrooms = req.user.role === "teacher" ?
    await Classroom.find({ teacherId: req.user._id }).populate("students", "name email createdAt") :
    await Classroom.find({ students: req.user._id }).select("-students").populate("teacherId", "name email");
  res.json({ classrooms });
}

export async function getClassroomById(req, res) {
  const classId = await requireClass(req.user, req.params.classId);
  const query = Classroom.findById(classId).populate("teacherId", "name email");
  if (req.user.role === "teacher") query.populate("students", "name email createdAt");
  else query.select("-students");
  res.json({ success: true, classroom: await query });
}

export async function deleteClassroom(req, res) {
  const classId = await requireClass(req.user, req.params.classId, true);
  for await (const note of Note.find({ classroomId: classId }).cursor()) await removeNote(note);
  await Classroom.deleteOne({ _id: classId, teacherId: req.user._id });
  req.app.get("io")?.in(classId).socketsLeave(classId);
  res.json({ success: true, message: "Classroom deleted." });
}
