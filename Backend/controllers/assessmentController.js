import { Router } from "express";
import { z } from "zod";
import { draftFromNotes } from "../rag/assessments.js";
import { requireClass, id, fail } from "../middleware/access.js";
import { authorizeRoles } from "../middleware/authMiddleware.js";

export function active(paper, now = Date.now()) {
  const end = paper.endTime || paper.dueDate;
  return paper.status === "published" && paper.isActive !== false &&
    (!paper.startTime || now >= +paper.startTime) && (!end || now <= +end);
}

function publicPaper(paper) {
  const isActive = active(paper);
  const result = paper.toObject();
  result.isActive = isActive;
  result.questions = result.questions.map(({ _id, question, options, type, marks }) =>
    isActive ? { _id, question, options, type, marks } : { _id });
  return result;
}

export async function loadPaper(Model, paperId, user, teacherOnly = false) {
  const paper = await Model.findById(id(paperId));
  if (!paper) fail(404, "Assessment not found.");
  await requireClass(user, paper.classroomId, teacherOnly);
  if (user.role === "student" && paper.status !== "published") fail(404, "Assessment not found.");
  return paper;
}

const text = z.string().trim().min(1).max(4000);
const source = z.object({ title: z.string(), noteId: z.string(), page: z.number().positive() }).optional();
const item = z.object({ _id: z.string().optional(), question: text, source });
const mcq = item.extend({ options: z.array(text).length(4), correctAnswer: text })
  .refine(q => new Set(q.options).size === 4 && q.options.includes(q.correctAnswer));
const written = item.extend({ answerKey: text, answerGuidelines: z.string().max(4000).optional(),
  marks: z.number().positive().max(100), type: z.enum(["short","medium","long"]).optional() });

export function assessmentRoutes({ Model, Submission, kind, key, plural, label }) {
  const router = Router();
  const teacher = authorizeRoles("teacher");
  router.post("/generate-ai", teacher, async (req, res) => {
    const { classroomId, noteIds, topic } = req.body || {};
    const { questions, notes, textLength } = await draftFromNotes(req.user, kind, classroomId, noteIds, topic);
    const totalMarks = questions.reduce((sum, q) => sum + (q.marks ?? 1), 0);
    const title = label + " · " + (topic?.trim() || notes.slice(0, 2).map(n => n.title).join(", "));
    const paper = await Model.create({
      classroomId, title, questions, generatedFrom: notes.map(n => n._id),
      ...(kind === "quiz" ? { noteId: notes[0]._id } : { totalMarks }), status: "draft"
    });
    res.status(201).json({ success: true, [kind]: paper, stats: {
      totalNotes: notes.length, processedNotes: notes.length, questionsGenerated: questions.length, totalMarks, textLength
    } });
  });

  router.get("/classroom/:classroomId", teacher, async (req, res) => {
    const classroomId = await requireClass(req.user, req.params.classroomId, true);
    const papers = await Model.find({ classroomId }).sort({ createdAt: -1 });
    res.json({ success: true, count: papers.length, [plural]: papers });
  });
  router.get("/active/classroom/:classroomId", async (req, res) => {
    const classroomId = await requireClass(req.user, req.params.classroomId);
    const papers = await Model.find({ classroomId, status: "published" }).sort({ createdAt: -1 });
    res.json({ success: true, count: papers.length, [plural]: papers.map(publicPaper) });
  });
  router.get("/:id", async (req, res) => {
    const paper = await loadPaper(Model, req.params.id, req.user);
    res.json(req.user.role === "teacher" ? paper : publicPaper(paper));
  });
  router.put("/:id", teacher, async (req, res) => {
    const paper = await loadPaper(Model, req.params.id, req.user, true);
    const data = z.object({
      title: text.optional(), description: z.string().max(4000).optional(),
      questions: z.array(kind === "quiz" ? mcq : written).min(1).max(100).optional()
    }).parse(req.body);
    if (data.questions) {
      const ids = data.questions.map(q => q._id).filter(Boolean);
      if (new Set(ids).size !== ids.length) fail(400, "Duplicate question IDs.");
      if (paper.status === "published" && (data.questions.length !== paper.questions.length ||
        data.questions.some((q, i) => q._id !== paper.questions[i].id ||
          q.marks !== paper.questions[i].marks || q.question !== paper.questions[i].question ||
          q.correctAnswer !== paper.questions[i].correctAnswer ||
          (kind === "quiz" && JSON.stringify(q.options) !== JSON.stringify(paper.questions[i].options))))) {
        fail(409, "Only titles, descriptions and written answer keys can change after publication.");
      }
      if (kind !== "quiz") paper.totalMarks = data.questions.reduce((sum, q) => sum + q.marks, 0);
    }
    paper.set(data);
    await paper.save();
    res.json({ success: true, [kind]: paper });
  });
  router.put("/:id/publish", teacher, async (req, res) => {
    const paper = await loadPaper(Model, req.params.id, req.user, true);
    if (paper.status !== "draft") fail(409, "Already published.");
    const date = z.coerce.date().nullish();
    const { dueDate, duration, startTime, endTime } = z.object({
      dueDate: date, duration: z.number().int().positive().nullish(), startTime: date, endTime: date
    }).parse(req.body || {});
    if (kind === "assignment") {
      if (dueDate && dueDate <= new Date()) fail(400, "Choose a future deadline.");
      paper.dueDate = dueDate ?? null;
    } else {
      paper.duration = duration ?? null;
      paper.startTime = startTime || (duration ? new Date() : null);
      paper.endTime = endTime || (duration ? new Date(+paper.startTime + duration * 60000) : null);
      if (paper.endTime && (+paper.endTime <= Date.now() || paper.endTime <= paper.startTime)) {
        fail(400, "Choose an end time after the start time and the current time.");
      }
    }
    paper.status = "published";
    paper.isActive = true;
    await paper.save();
    res.json({ success: true, [kind]: paper });
  });
  router.delete("/:id", teacher, async (req, res) => {
    const paper = await loadPaper(Model, req.params.id, req.user, true);
    if (await Submission.exists({ [key]: paper._id })) fail(409, "This assessment has student submissions.");
    await paper.deleteOne();
    res.json({ success: true, message: "Deleted." });
  });
  return router;
}
