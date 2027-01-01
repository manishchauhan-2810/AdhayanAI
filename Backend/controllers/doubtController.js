import Doubt from "../models/Doubt.js";
import { requireClass, id, fail } from "../middleware/access.js";
import { z } from "zod";

const message = z.string().trim().min(1).max(5000);
export async function createDoubt(req, res) {
  const classId = await requireClass(req.user, req.body?.classId);
  const { title, description } = z.object({ title: message, description: z.string().max(5000).optional() }).parse(req.body);
  const doubt = await Doubt.create({ classId, authorId: req.user.id, authorName: req.user.name,
    title, description, createdAt: new Date() });
  req.app.get("io").to(classId).emit("doubt_added", doubt);
  res.status(201).json(doubt);
}

export async function getDoubts(req, res) {
  const classId = await requireClass(req.user, req.params.classId);
  res.json(await Doubt.find({ classId }).sort({ createdAt: -1 }));
}

export async function addReply(req, res) {
  const doubt = await Doubt.findById(id(req.params.doubtId));
  if (!doubt) fail(404, "Doubt not found.");
  const classId = await requireClass(req.user, doubt.classId);
  doubt.replies.push({ authorId: req.user.id, authorName: req.user.name,
    message: message.parse(req.body?.message), createdAt: new Date() });
  const reply = doubt.replies.at(-1);
  await doubt.save();
  req.app.get("io").to(classId).emit("reply_added", { doubtId: doubt.id, reply });
  res.json(reply);
}
