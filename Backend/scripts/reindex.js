import "dotenv/config";
import mongoose from "mongoose";
import connectDB from "../config/db.js";
import Note from "../models/Note.js";
import Classroom from "../models/Classroom.js";
import { processNext, queueNote } from "../rag/indexing.js";
import { indexVersion } from "../rag/embeddings.js";

await connectDB();
try {
  const all = process.argv.includes("--all");
  const query = all ? {} : { $or: [{ indexVersion: { $ne: indexVersion } }, { indexStatus: { $ne: "ready" } }] };
  for await (const note of Note.find(query).cursor()) {
    if (!mongoose.isObjectIdOrHexString(note.classroomId) ||
        !await Classroom.exists({ _id: note.classroomId })) {
      console.warn("Skipped orphan note", note.id);
      continue;
    }
    await queueNote(note.id);
    const result = await processNext(note.id);
    console.log(note.id, result ? (result.ok ? "ready" : "failed") : "claimed by another worker");
    if (result && !result.ok) process.exitCode = 1;
  }
} finally {
  await mongoose.disconnect();
}
