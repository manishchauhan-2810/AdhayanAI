import { requireNote, fail } from "../middleware/access.js";
import QuestionBank from "../models/QuestionBank.js";
import { draftFromNotes } from "../rag/assessments.js";

export async function generateQuestionBank(req, res) {
  const note = await requireNote(req.user, req.body?.noteId, true);
  const { questions } = await draftFromNotes(req.user, "questionBank", note.classroomId, [note.id], req.body.topic);
  const questionBank = await QuestionBank.findOneAndUpdate({ noteId: note._id }, { $set: { questions } },
    { upsert: true, new: true, runValidators: true });
  res.status(201).json({ success: true, questionBank });
}

export async function getQuestionBank(req, res) {
  const note = await requireNote(req.user, req.params.noteId, true);
  const bank = await QuestionBank.findOne({ noteId: note._id });
  if (!bank) fail(404, "No question bank for this PDF yet.");
  res.json(bank);
}
