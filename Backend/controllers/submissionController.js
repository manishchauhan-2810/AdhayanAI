import { Router } from "express";
import { z } from "zod";
import { buildRubric, gradeAnswers } from "../rag/assessments.js";
import { fail, id } from "../middleware/access.js";
import { authorizeRoles } from "../middleware/authMiddleware.js";
import { active, loadPaper } from "./assessmentController.js";

function scoreWritten(submission) {
  submission.marksObtained = submission.answers.reduce((sum, a) => sum + a.marksAwarded, 0);
  submission.percentage = +(submission.marksObtained * 100 / submission.totalMarks).toFixed(2);
  submission.status = "checked";
  submission.checkedAt = new Date();
  submission.isResultPublished = false;
}

export function submissionRoutes({ Model, Submission, kind, key, route }) {
  const router = Router();
  const teacher = authorizeRoles("teacher");
  const student = authorizeRoles("student");
  const quiz = kind === "quiz";
  const load = (req, paperId) => loadPaper(Model, paperId, req.user, req.user.role === "teacher");

  router.post("/submit", student, async (req, res) => {
    const paper = await load(req, req.body?.[key]);
    const studentId = req.user.id;
    if (!active(paper, Date.now()) && !(paper.endTime && Date.now() >= +paper.endTime &&
        active(paper, +paper.endTime) && Date.now() - paper.endTime <= 15000)) {
      fail(409, "This assessment is not open for submissions.");
    }
    const answers = z.array(z.object({ questionId: z.string(),
      answer: z.string().max(12000).optional(), selectedAnswer: z.string().max(4000).optional()
    })).max(paper.questions.length).parse(req.body.answers);
    const submitted = new Map(answers.map(a => [a.questionId, a]));
    if (submitted.size !== answers.length || answers.some(a => !paper.questions.some(q => q.id === a.questionId))) {
      fail(400, "Unknown or duplicate question.");
    }
    const filter = { [key]: paper._id, studentId };
    if (await Submission.exists(filter)) fail(409, "Already submitted.");
    const rows = paper.questions.map(q => {
      const a = submitted.get(q.id);
      if (quiz) {
        const selectedAnswer = a?.selectedAnswer || "";
        if (selectedAnswer && !q.options.includes(selectedAnswer)) fail(400, "Invalid option.");
        return { questionId: q.id, selectedAnswer, correctAnswer: q.correctAnswer,
          isCorrect: Boolean(selectedAnswer) && selectedAnswer === q.correctAnswer };
      }
      return { questionId: q.id, question: q.question, studentAnswer: a?.answer || "",
        answerKey: q.answerKey, marks: q.marks };
    });
    const score = rows.filter(a => a.isCorrect).length;
    const result = quiz ? { score, totalQuestions: rows.length, percentage: +(100 * score / rows.length).toFixed(2) }
      : { totalMarks: paper.totalMarks, status: "pending" };
    const saved = await Submission.create({ ...filter, ...result, studentName: req.user.name, answers: rows });
    res.status(201).json({ success: true, submission: { _id: saved._id, submittedAt: saved.submittedAt, ...result } });
  });

  async function own(req) {
    if (req.params.studentId !== req.user.id) fail(403, "You can only view your own submission.");
    const paper = await load(req, req.params.id);
    return Submission.findOne({ [key]: paper._id, studentId: req.user._id });
  }
  router.get("/check/:id/:studentId", student, async (req, res) => {
    const sub = await own(req);
    const published = Boolean(sub && (quiz || sub.isResultPublished));
    res.json({ hasSubmitted: !!sub, submissionId: sub?._id ?? null, isResultPublished: published,
      status: sub ? (published ? "checked" : "pending") : null });
  });
  router.get("/result/:id/:studentId", student, async (req, res) => {
    const sub = await own(req);
    if (!sub) fail(404, "No submission found.");
    if (!quiz && !sub.isResultPublished) fail(403, "Results not published yet.");
    await sub.populate(key, quiz ? "title questions" : "title totalMarks");
    res.json({ success: true, submission: sub });
  });
  router.get(`/${route}/:id`, teacher, async (req, res) => {
    const paper = await load(req, req.params.id);
    const submissions = await Submission.find({ [key]: paper._id }).populate("studentId", "name email").sort({ submittedAt: -1 });
    res.json({ success: true, count: submissions.length, submissions });
  });
  if (quiz) return router;

  async function teacherSubmission(req) {
    const sub = await Submission.findById(id(req.params.id));
    if (!sub) fail(404, "No submission found.");
    await load(req, sub[key]);
    return sub;
  }
  router.get("/submission/:id", teacher, async (req, res) => {
    const sub = await teacherSubmission(req);
    await sub.populate([{ path: key, select: "title totalMarks questions" }, { path: "studentId", select: "name email" }]);
    res.json({ success: true, submission: sub });
  });
  router.post("/check-with-ai/:id", teacher, async (req, res) => {
    const paper = await load(req, req.params.id);
    const pending = await Submission.find({ [key]: paper._id, status: "pending" });
    if (!pending.length) fail(409, "No pending submissions.");
    const rubric = await buildRubric(req.user, paper);
    let checkedCount = 0;
    let lastError;
    for (const sub of pending) {
      try {
        const grades = await gradeAnswers(sub.answers, rubric);
        sub.answers.forEach((ans, i) => {
          ans.set(grades[i]);
          ans.answerKey = rubric.get(ans.questionId).key;
        });
        scoreWritten(sub);
        await sub.save();
        checkedCount++;
      } catch (error) {
        lastError = error;
        if ([429, 503].includes(error.status)) break;
      }
    }
    if (!checkedCount && lastError) throw lastError;
    res.json({ success: true, checkedCount, failedCount: pending.length - checkedCount, totalSubmissions: pending.length });
  });
  router.put("/update-marks/:id", teacher, async (req, res) => {
    const sub = await teacherSubmission(req);
    const changes = z.array(z.object({ questionId: z.string(), marksAwarded: z.number().nonnegative(),
      teacherFeedback: z.string().max(2000).optional() })).min(1).parse(req.body?.answers);
    for (const change of changes) {
      const answer = sub.answers.find(a => a.questionId === change.questionId);
      if (!answer || change.marksAwarded > answer.marks) fail(400, "Invalid question or mark.");
      if (answer.marksAwarded !== change.marksAwarded || answer.checkedBy === "pending" ||
          (change.teacherFeedback !== undefined && change.teacherFeedback !== answer.teacherFeedback)) {
        answer.marksAwarded = change.marksAwarded;
        answer.teacherFeedback = change.teacherFeedback ?? answer.teacherFeedback;
        answer.checkedBy = answer.aiMarks == null ? "teacher" : "both";
      }
    }
    if (sub.answers.some(a => a.checkedBy === "pending")) fail(400, "Review all answers before saving.");
    scoreWritten(sub);
    await sub.save();
    res.json({ success: true, submission: sub });
  });
  router.post("/publish-results/:id", teacher, async (req, res) => {
    const paper = await load(req, req.params.id);
    const result = await Submission.updateMany({ [key]: paper._id, status: "checked", isResultPublished: false },
      { $set: { isResultPublished: true }, $inc: { __v: 1 } });
    res.json({ success: true, count: result.modifiedCount, message: "Results published." });
  });
  return router;
}
