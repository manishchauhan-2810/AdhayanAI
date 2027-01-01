import { randomUUID } from "node:crypto";
import { buffer } from "node:stream/consumers";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import Note from "../models/Note.js";
import NoteChunk from "../models/NoteChunk.js";
import { notesBucket } from "../config/gridfs.js";
import { readPages } from "../utils/pdfExtractor.js";
import { embeddings, indexVersion } from "./embeddings.js";
import { fail } from "../middleware/access.js";

const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 750, chunkOverlap: 110 });
const lease = 15 * 60 * 1000;

// Claim a persisted job. A server restart cannot lose pending uploads.
export async function processNext(noteId) {
  const revision = randomUUID();
  const filter = noteId ? { _id: noteId } : {};
  const note = await Note.findOneAndUpdate({
    ...filter, $or: [
      { indexStatus: "pending" },
      { indexStatus: "indexing", indexStartedAt: { $lt: new Date(Date.now() - lease) } }
    ]
  }, { $set: { indexStatus: "indexing", indexStartedAt: new Date(), indexJob: revision } },
  { sort: { createdAt: 1 }, new: true });
  if (!note) return null;

  const scope = { noteId: note._id, classroomId: note.classroomId };
  const owner = { _id: note._id, indexJob: revision };
  try {
    const bytes = await buffer(notesBucket().openDownloadStream(note.fileId));
    const { pages, pageCount } = await readPages(bytes);
    const documents = await splitter.splitDocuments(pages);
    if (!documents.length || documents.length > 3000) fail(422, "Split the PDF into smaller sections.");
    for (let i = 0; i < documents.length; i += 36) {
      const batch = documents.slice(i, i + 36);
      const vectors = await embeddings.embedDocuments(batch.map(d => d.pageContent));
      const active = await Note.updateOne(owner, { $set: { indexStartedAt: new Date() } });
      if (!active.matchedCount) throw new Error("Indexing cancelled");
      await NoteChunk.insertMany(batch.map((doc, j) => ({
        ...scope, revision, position: i + j, page: doc.metadata.page,
        text: doc.pageContent, vector: vectors[j]
      })));
    }
    // Queries only see the revision after all its chunks are stored.
    const result = await Note.updateOne(owner, {
      $set: { indexStatus: "ready", indexVersion, revision, pageCount, chunkCount: documents.length },
      $unset: { indexError: 1, indexJob: 1, indexStartedAt: 1 }
    });
    if (!result.matchedCount) throw new Error("Indexing cancelled");
  } catch (error) {
    const message = error.expose ? error.message :
      "Could not index the file. Check the model download and database, then retry.";
    await Note.updateOne(owner, {
      $set: { indexStatus: "failed", indexError: message },
      $unset: { indexJob: 1, indexStartedAt: 1 }
    });
    await NoteChunk.deleteMany({ ...scope, revision });
    console.warn("Indexing failed", note.id, error.name, message);
    return { id: note.id, ok: false };
  }
  if (note.revision) await NoteChunk.deleteMany({ ...scope, revision: note.revision });
  return { id: note.id, ok: true };
}

let running = false;
export async function drainQueue() {
  if (running) return;
  running = true;
  try {
    while (await processNext()) { /* one PDF at a time */ }
  } catch (error) {
    console.error("Index queue paused. Will retry.", error.name);
  } finally {
    running = false;
  }
}

export function startIndexer() {
  drainQueue();
  setInterval(drainQueue, 30000).unref();
}

export async function queueNote(noteId) {
  return Note.findOneAndUpdate({ _id: noteId, indexStatus: { $nin: ["pending", "indexing"] } },
    { $set: { indexStatus: "pending" }, $unset: { indexError: 1 } }, { new: true });
}
