import { BaseRetriever } from "@langchain/core/retrievers";
import { Document } from "@langchain/core/documents";
import Note from "../models/Note.js";
import NoteChunk from "../models/NoteChunk.js";
import { embeddings, indexVersion } from "./embeddings.js";
import { fail, id, requireClass } from "../middleware/access.js";

const terms = text => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(w => w.length > 2) ?? []);

export function similarity(vector, query, text, tokens) {
  // Both MiniLM vectors are unit length. Their dot product is cosine similarity.
  const cosine = vector.reduce((sum, n, i) => sum + n * query[i], 0);
  const words = terms(text);
  let common = 0;
  for (const t of tokens) if (words.has(t)) common++;
  return cosine + 0.12 * common / Math.max(1, tokens.size);
}

class ClassroomRetriever extends BaseRetriever {
  static lc_name() { return "ClassroomRetriever"; }
  constructor(classroomId, notes, { limit = 5, coverage = false, threshold = 0.27 } = {}) {
    super();
    this.classroomId = classroomId;
    this.notes = notes;
    this.limit = limit;
    this.coverage = coverage;
    this.threshold = threshold;
  }

  async _getRelevantDocuments(query) {
    const vector = await embeddings.embedQuery(query);
    const tokens = terms(query);
    const byId = new Map(this.notes.map(n => [String(n._id), n]));
    const ranked = new Map();
    const cursor = NoteChunk.find({
      classroomId: this.classroomId,
      noteId: { $in: this.notes.map(n => n._id) },
      revision: { $in: this.notes.map(n => n.revision) }
    }).lean().cursor({ batchSize: 96 });
    // Bound memory while scanning a classroom on ordinary MongoDB.
    for await (const chunk of cursor) {
      const key = String(chunk.noteId);
      const note = byId.get(key);
      if (!note || chunk.revision !== note.revision) continue;
      const score = similarity(chunk.vector, vector, chunk.text, tokens);
      if (score < this.threshold) continue;
      const group = this.coverage ? key : "all";
      const best = ranked.get(group) ?? [];
      best.push({ score, doc: new Document({ pageContent: chunk.text,
        metadata: { noteId: key, title: note.title, fileId: String(note.fileId), page: chunk.page, position: chunk.position }
      }) });
      best.sort((a, b) => b.score - a.score);
      if (best.length > this.limit) best.pop();
      ranked.set(group, best);
    }
    if (this.coverage && ranked.size !== this.notes.length) fail(409, "Some pages are missing. Reindex the selected notes.");
    const docs = [];
    // Round robin ensures that the first PDF cannot crowd out other selected notes.
    for (let i = 0; i < this.limit; i++) {
      for (const group of ranked.values()) {
        if (group[i]) docs.push(group[i].doc);
        if (docs.length === this.limit) return docs;
      }
    }
    return docs;
  }
}

export async function retrieverFor(user, classId, noteIds, options = {}) {
  const classroomId = await requireClass(user, classId, options.teacherOnly);
  const filter = { classroomId, indexStatus: "ready", indexVersion, revision: { $type: "string" } };
  if (noteIds !== undefined) {
    if (!Array.isArray(noteIds) || !noteIds.length || noteIds.length > 12) fail(400, "Choose between 1 and 12 notes.");
    filter._id = { $in: [...new Set(noteIds.map(id))] };
  } else if (options.teacherOnly) fail(400, "Select notes for this assessment.");
  const notes = await Note.find(filter).select("title fileId revision").lean();
  if (!notes.length || (filter._id && notes.length !== filter._id.$in.length)) {
    fail(409, "Choose ready notes in this class. The teacher can index older PDFs under Notes.");
  }
  return new ClassroomRetriever(classroomId, notes, options);
}

export const asSources = docs => docs.map(({ pageContent, metadata }, i) => ({
  number: i + 1, ...metadata, text: pageContent
}));
