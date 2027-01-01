import { Router } from "express";
import { z } from "zod";
import { retrieverFor, asSources } from "../rag/retriever.js";
import { generateJSON } from "../rag/chain.js";

const router = Router();
const missing = { answer: "I couldn't find enough evidence in the selected class notes. Try a more specific question or a different PDF.", sources: [] };

router.post("/ask", async (req, res) => {
  const { classroomId, noteIds, question } = z.object({
    classroomId: z.string(), noteIds: z.array(z.string()).optional(), question: z.string().trim().min(2).max(1000)
  }).parse(req.body);
  const retriever = await retrieverFor(req.user, classroomId, noteIds);
  const sources = asSources(await retriever.invoke(question));
  if (!sources.length) return res.json(missing);

  const result = await generateJSON(
    'Answer the question in the language of the question. Cite evidence in the answer as [1], [2] etc using only the supplied source numbers. Return {"answer":"concise explanation with citations","supported":true}. If evidence is insufficient return {"answer":"","supported":false}.',
    { question, sources: sources.map(({ number, text }) => ({ number, text })) },
    z.object({ answer: z.string().trim().max(6000), supported: z.boolean() })
  );
  if (!result.supported) return res.json(missing);
  const used = new Set([...result.answer.matchAll(/\[(\d+)\]/g)].map(m => Number(m[1])));
  if (!used.size || [...used].some(n => !sources[n - 1])) return res.json(missing);
  res.json({ answer: result.answer, sources: sources.filter(s => used.has(s.number)) });
});

export default router;
