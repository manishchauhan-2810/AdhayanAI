import { z } from "zod";
import { generateJSON } from "./chain.js";
import { asSources, retrieverFor } from "./retriever.js";
import { fail } from "../middleware/access.js";

const text = z.string().trim().min(1).max(3500);
const formats = {
  quiz: [
    20, "20 distinct multiple-choice questions. Give four distinct option strings and copy the exact correct option into correctAnswer.",
    '{"question":"...","options":["...","...","...","..."],"correctAnswer":"...","source":1}',
    { options: z.array(text).length(4).refine(a => new Set(a).size === 4), correctAnswer: text }
  ],
  assignment: [5, "5 short-answer questions, two marks each. Include model answers and grading criteria."],
  testPaper: [11, "11 questions in order: 5 short (2 marks each), 4 medium (5 each), 2 long (10 each). Include model answers and grading criteria."],
  questionBank: [30, "30 distinct practice questions in order: 10 easy, 10 medium, then 10 hard.",
    '{"question":"...","source":1}', {}]
};

export async function draftFromNotes(user, kind, classroomId, noteIds, topic = "") {
  const retriever = await retrieverFor(user, classroomId, noteIds, {
    teacherOnly: true, limit: 12, coverage: true, threshold: -2
  });
  const focus = z.string().trim().max(250).parse(topic);
  const query = focus || "Key definitions, concepts, steps, comparisons, applications and examples of " +
    retriever.notes.map(n => n.title).join(", ");
  const sources = asSources(await retriever.invoke(query));
  const [count, instruction, format, extra] = formats[kind];
  const item = z.object({ question: text, source: z.number().int().min(1).max(sources.length),
    ...(extra || { answerKey: text, answerGuidelines: z.string().max(1500).optional() })
  }).refine(q => !q.options || q.options.includes(q.correctAnswer));
  const schema = z.object({ questions: z.array(item).length(count)
    .refine(items => new Set(items.map(q => q.question.toLowerCase())).size === count) });
  const result = await generateJSON(
    `Create exactly ${instruction} Base every question on the passages. Cover the selected notes and prioritize the focus if provided. Keep answers concise. Include the supporting passage number as source. Return {"questions":[...]} with items like ${format || '{"question":"...","answerKey":"...","answerGuidelines":"...","source":1}'}`,
    { focus, passages: sources.map(({ number, text }) => ({ number, text })) }, schema, kind === "assignment" ? 1800 : 4600
  );
  const questions = result.questions.map(({ source, ...q }, i) => {
    const { title, noteId, page } = sources[source - 1];
    q.source = { title, noteId, page };
    if (kind === "assignment") q.marks = 2;
    if (kind === "testPaper") [q.type, q.marks] = i < 5 ? ["short", 2] : i < 9 ? ["medium", 5] : ["long", 10];
    if (kind === "questionBank") [q.type, q.marks] = i < 10 ? ["easy", 2] : i < 20 ? ["medium", 3] : ["hard", 5];
    return q;
  });
  return { questions, notes: retriever.notes, textLength: sources.reduce((s, p) => s + p.text.length, 0) };
}

// Retrieve from the original notes using each teacher question, once per batch.
// Student text never controls which evidence or rubric is sent to the model.
export async function buildRubric(user, paper) {
  const retriever = await retrieverFor(user, paper.classroomId, paper.generatedFrom.map(String), {
    teacherOnly: true, limit: 1, threshold: -2
  });
  const rubric = new Map();
  for (const q of paper.questions) {
    const [doc] = await retriever.invoke(q.question);
    if (!doc) fail(409, "The source notes are unavailable. Reindex them or grade manually.");
    rubric.set(String(q._id), { question: q.question, key: q.answerKey,
      guidelines: q.answerGuidelines, marks: q.marks, evidence: doc.pageContent,
      source: { title: doc.metadata.title, page: doc.metadata.page } });
  }
  return rubric;
}

export async function gradeAnswers(answers, rubric) {
  const results = [];
  const items = answers.map((ans, i) => {
    const context = rubric.get(ans.questionId);
    if (!context) fail(409, "Questions have changed. Review this submission manually.");
    return { number: i + 1, ...context, answer: ans.studentAnswer?.trim() || "" };
  });
  for (let i = 0; i < items.length; i += 4) {
    const batch = items.slice(i, i + 4).filter(item => item.answer);
    if (!batch.length) continue;
    const response = await generateJSON(
      'Grade each answer against its key and supporting evidence. Allow partial credit. Give brief actionable feedback. Return {"grades":[{"number":1,"score":1.5,"feedback":"..."}]} with one entry per supplied number, between zero and its maximum marks.',
      { items: batch }, z.object({ grades: z.array(z.object({
        number: z.number().int(), score: z.number().min(0), feedback: text
      })).length(batch.length).refine(rows => batch.every(item => rows.some(
        row => row.number === item.number && row.score <= item.marks))) })
    );
    results.push(...response.grades);
  }
  return items.map(item => {
    const grade = results.find(r => r.number === item.number);
    return { marksAwarded: grade?.score ?? 0, aiMarks: grade?.score ?? 0,
      aiFeedback: grade ? `${grade.feedback} (${item.source.title}, p. ${item.source.page})` : "No answer submitted.",
      checkedBy: "ai" };
  });
}
