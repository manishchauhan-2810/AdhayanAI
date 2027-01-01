import mongoose from "mongoose";

const noteSchema = new mongoose.Schema({
  title: { type: String, required: true },
  uploadedBy: { type: String, required: true },
  classroomId: { type: String, required: true, index: true },
  indexStatus: { type: String, enum: ["pending", "indexing", "ready", "failed"] },
  indexError: String,
  indexStartedAt: Date,
  indexJob: String,
  revision: String,
  indexVersion: String,
  chunkCount: Number,
  pageCount: Number,
  fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
  createdAt: { type: Date, default: Date.now },
});

noteSchema.index({ indexStatus: 1, createdAt: 1 });

export default mongoose.model("Note", noteSchema);
