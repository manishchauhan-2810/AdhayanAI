import mongoose from "mongoose";

const schema = new mongoose.Schema({
  classroomId: { type: String, required: true },
  noteId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "Note" },
  revision: { type: String, required: true },
  position: { type: Number, required: true },
  page: { type: Number, required: true },
  text: { type: String, required: true },
  vector: { type: [Number], required: true }
}, { versionKey: false });
schema.index({ classroomId: 1, noteId: 1, revision: 1, position: 1 }, { unique: true });
export default mongoose.model("NoteChunk", schema);
