import multer from "multer";
import { pipeline } from "node:stream/promises";
import Note from "../models/Note.js";
import Classroom from "../models/Classroom.js";
import NoteChunk from "../models/NoteChunk.js";
import QuestionBank from "../models/QuestionBank.js";
import { notesBucket } from "../config/gridfs.js";
import { requireClass, requireNote, fail } from "../middleware/access.js";
import { drainQueue, queueNote } from "../rag/indexing.js";
import { indexVersion } from "../rag/embeddings.js";

const upload = multer({ storage: multer.memoryStorage(), limits: {
  fileSize: 10 * 1024 * 1024, fields: 5, files: 1, fieldSize: 2048
} });

export const uploadNote = [upload.single("file"), async (req, res) => {
  const classroomId = await requireClass(req.user, req.body?.classroomId, true);
  const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
  if (!title || title.length > 180) fail(400, "Enter a title up to 180 characters.");
  if (!req.file || req.file.mimetype !== "application/pdf" ||
      !req.file.buffer.subarray(0, 1024).includes("%PDF-")) fail(400, "Please upload a PDF.");
  const bucket = notesBucket();
  const stream = bucket.openUploadStream(req.file.originalname, { metadata: { classroomId } });
  let note;
  try {
    await pipeline([req.file.buffer], stream);
    note = await Note.create({ title, classroomId, uploadedBy: req.user.name,
      fileId: stream.id, indexStatus: "pending" });
  } catch (error) {
    await bucket.delete(stream.id).catch(() => {});
    throw error;
  }
  res.status(201).json({ note, message: "Uploaded. Preparing searchable text." });
  drainQueue();
}];

export async function getNotes(req, res) {
  const ids = await Classroom.find({ teacherId: req.user._id }).distinct("_id");
  res.json(await Note.find({ classroomId: { $in: ids.map(String) } }).sort({ createdAt: -1 }));
}

export async function getNotesByClassroom(req, res) {
  const classroomId = await requireClass(req.user, req.params.classroomId);
  const notes = await Note.find({ classroomId }).select("-indexJob -revision").sort({ createdAt: -1 }).lean();
  for (const note of notes) {
    if (!note.indexStatus || (note.indexStatus === "ready" && note.indexVersion !== indexVersion)) {
      note.indexStatus = "unindexed";
    }
  }
  res.json({ success: true, count: notes.length, notes });
}

export async function getNoteFile(req, res) {
  const note = await requireNote(req.user, req.params.fileId, false, "fileId");
  const stream = notesBucket().openDownloadStream(note.fileId);
  res.type("application/pdf").set("Cache-Control", "private, no-store");
  stream.on("error", () => {
    if (res.headersSent) res.destroy();
    else res.status(404).type("json").json({ error: "Missing PDF." });
  });
  res.on("close", () => stream.destroy());
  stream.pipe(res);
}

export async function reindexNote(req, res) {
  const note = await requireNote(req.user, req.params.noteId, true);
  const queued = await queueNote(note.id);
  res.status(202).json({ note: queued || note });
  drainQueue();
}

export async function removeNote(note) {
  await Note.deleteOne({ _id: note._id });
  await Promise.all([
    NoteChunk.deleteMany({ noteId: note._id }),
    QuestionBank.deleteMany({ noteId: note._id }),
    notesBucket().delete(note.fileId).catch(err => {
      if (!err.message.includes("FileNotFound")) throw err;
    })
  ]);
}

export async function deleteNote(req, res) {
  const note = await requireNote(req.user, req.params.noteId, true);
  await removeNote(note);
  res.json({ success: true, message: "Note deleted." });
}
