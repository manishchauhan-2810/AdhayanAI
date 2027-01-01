import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import mongoose from "mongoose";
import { similarity } from "../rag/retriever.js";
import NoteChunk from "../models/NoteChunk.js";

test("normalized vectors and keyword overlap affect ranking", () => {
  const tokens = new Set(["pdf"]);
  assert.ok(similarity([1,0],[1,0],"pdf", tokens) > similarity([1,0],[1,0],"notes",tokens));
  assert.ok(similarity([0,1],[1,0],"pdf",tokens) < similarity([1,0],[1,0],"notes",tokens));
});

test("classroom, GridFS, MiniLM, retrieval, grading and access controls", {
  skip: !process.env.TEST_MONGO_PORT, timeout: 180000
}, async t => {
  const port = Number(process.env.TEST_MONGO_PORT);
  assert.ok(Number.isInteger(port) && port > 0);
  const dbName = "adh_test_" + randomUUID().replaceAll("-", "");
  let calls = 0;
  let invalid = false;
  const mock = http.createServer(async (req, res) => {
    let body = "";
    for await (const bytes of req) body += bytes;
    const request = JSON.parse(body);
    const task = request.messages[0].content;
    const data = JSON.parse(request.messages[1].content);
    calls++;
    let result;
    if (data.sources) {
      const evidence = data.sources.find(s => s.text.includes("Flashcard"));
      result = { supported: true, answer: `Flashcards are generated from documents [${invalid ? 99 : evidence?.number}].` };
    } else if (data.items) {
      result = { grades: data.items.map(a => ({ number: a.number, score: invalid ? 99 : 1.5, feedback: "Review evidence." })) };
    } else {
      const n = Number(task.match(/Create exactly (\d+)/)[1]);
      result = { questions: Array.from({ length: n }, (_, i) => ({
        question: "What is flashcard " + i + "?", source: 1, options: ["A","B","C","D"],
        correctAnswer: "A", answerKey: "A", answerGuidelines: "Accept equivalents"
      })) };
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ id: "mock", object: "chat.completion", model: request.model,
      choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(result) } }] }));
  });
  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");
  Object.assign(process.env, { NODE_ENV: "test", PORT: "0", JWT_SECRET: randomUUID(),
    GROQ_API_KEY: "local-test", TEST_GROQ_URL: "http://127.0.0.1:" + mock.address().port,
    MONGODB_URI: `mongodb://127.0.0.1:${port}/${dbName}` });
  const { server, io } = await import("../index.js");
  if (!server.listening) await once(server, "listening");
  t.after(async () => {
    io.close();
    mock.close();
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const url = "http://127.0.0.1:" + server.address().port + "/api";
  async function api(path, token, data, expected = 200, method = data ? "POST" : "GET") {
    const file = data instanceof FormData;
    const response = await fetch(url + path, { method, headers: {
      ...(token && { Authorization: "Bearer " + token }), ...(!file && { "Content-Type": "application/json" })
    }, body: file ? data : data ? JSON.stringify(data) : undefined });
    const raw = await response.text();
    assert.equal(response.status, expected, path + " " + raw.slice(0, 180));
    return raw.startsWith("%PDF") ? raw : JSON.parse(raw);
  }
  async function account(role, name) {
    const data = { name, email: name + "@example.test", password: randomUUID() };
    const user = await api("/" + role + "/register", null, data, 201);
    assert.ok(!user[role].password);
    return api("/" + role + "/login", null, data);
  }
  const { token: teacher } = await account("teacher", "teacher");
  const { token: student, student: { id: studentId } } = await account("student", "student");
  const { token: other } = await account("teacher", "other");
  const { classroom } = await api("/classroom/create", teacher, { name: "Computer Science" }, 201);
  const classroomId = classroom._id;
  const notesPath = "/notes/classroom/" + classroomId;
  await api(notesPath, null, null, 401, "GET");
  await api(notesPath, student, undefined, 403);
  await api("/classroom/join", student, { classCode: classroom.classCode });
  const pdf = await readFile(new URL("../../FrontendStudent/public/NoteCrafts_Synopsis_With_Diagrams.pdf", import.meta.url));
  const form = new FormData();
  form.append("title", "Original synopsis");
  form.append("classroomId", classroomId);
  form.append("file", new Blob([pdf], {type:"application/pdf"}), "sample.pdf");
  await api("/notes/upload", other, form, 403);
  const { note } = await api("/notes/upload", teacher, form, 201);
  async function ready() {
    for (let i = 0; i < 240; i++) {
      const [current] = (await api(notesPath, student)).notes;
      assert.notEqual(current.indexStatus, "failed", current.indexError);
      if (current.indexStatus === "ready") return current;
      await wait(400);
    }
    throw new Error("Indexing timed out");
  }
  const indexed = await ready();
  assert.equal(indexed.pageCount, 3);
  const file = "/notes/file/" + note.fileId;
  await api(file, other, undefined, 403);
  await api(file, student);
  const query = { classroomId, question: "What is a flashcard generated from?" };
  await api("/rag/ask", other, query, 403);
  await api("/rag/ask", student, { ...query, noteIds: [studentId] }, 409);
  const second = (await api("/classroom/create", teacher, {name: "Another class"}, 201)).classroom;
  await api("/rag/ask", teacher, { ...query, classroomId: second._id, noteIds: [note._id] }, 409);
  await api("/assignment/generate-ai", teacher, { classroomId: second._id, noteIds: [note._id] }, 409);
  await api("/notes/" + note._id, other, undefined, 403, "DELETE");
  const doubt = await api("/doubts", student, {classId: classroomId, title: "Could you clarify page three?"}, 201);
  await api("/doubts/" + doubt._id + "/replies", other, {message:"Unauthorized"}, 403);
  const reply = await api("/doubts/" + doubt._id + "/replies", teacher, {message:"See the class diagram."});
  assert.equal(reply.authorName, "teacher");
  assert.equal(calls, 0);
  const result = await api("/rag/ask", student, query);
  assert.equal(result.sources.length, 1, JSON.stringify(result));
  assert.equal(result.sources[0].noteId, note._id);
  assert.ok(result.sources[0].text.includes("Flashcard"));
  invalid = true;
  assert.deepEqual((await api("/rag/ask", teacher, query)).sources, []);
  invalid = false;
  await api("/notes/" + note._id + "/reindex", teacher, {}, 202);
  await ready();
  assert.equal(await NoteChunk.countDocuments({noteId:note._id}), indexed.chunkCount);
  const data = { classroomId, noteIds: [note._id], topic: "Flashcards" };
  await api("/quiz/generate-ai", student, data, 403);
  assert.equal((await api("/question-bank/generate", teacher, {noteId:note._id}, 201)).questionBank.questions.length, 30);
  for (const [route, kind, count] of [["quiz","quiz",20],["assignment","assignment",5],["test-paper","testPaper",11]]) {
    const path = "/" + route;
    const sub = "/" + route.split("-")[0] + "-submission";
    const paper = (await api(path+"/generate-ai", teacher, data, 201))[kind];
    assert.equal(paper.questions.length, count);
    assert.ok(paper.questions[0].source.page);
    const byId = path+"/"+paper._id;
    await api(byId, student, undefined, 404);
    await api(byId+"/publish", other, {}, 403, "PUT");
    await api(byId, teacher, { title:"Revised", questions:paper.questions }, 200, "PUT");
    await api(byId+"/publish", teacher, {}, 200, "PUT");
    const active = await api(byId, student);
    assert.ok(!active.questions[0].answerKey && !active.questions[0].correctAnswer);
    const answered = { [kind+"Id"]: paper._id, answers: [{questionId:paper.questions[0]._id, answer:"A",selectedAnswer:"A"}] };
    const saved = (await api(sub+"/submit", student, answered, 201)).submission;
    await api(sub+"/submit", student, answered, 409);
    const view = sub+"/result/"+paper._id+"/"+studentId;
    if (kind !== "quiz") {
      await api(view, student, undefined, 403);
      const check = sub+"/check-with-ai/"+paper._id;
      if (kind === "assignment") {
        invalid = true;
        await api(check, teacher, {}, 502);
        invalid = false;
      }
      assert.equal((await api(check, teacher, {})).checkedCount, 1);
      await api(view, student, undefined, 403);
      await api(sub+"/update-marks/"+saved._id,teacher,{answers:[{questionId:paper.questions[0]._id,marksAwarded:2}]},200,"PUT");
      assert.equal((await api(sub+"/publish-results/"+paper._id, teacher, {})).count, 1);
    }
    const final = (await api(view,student)).submission;
    assert.equal(final.answers.length,count);
    assert.equal(kind === "quiz" ? final.score : final.marksObtained,kind === "quiz" ? 1 : 2);
  }
  await api("/notes/"+note._id, teacher, undefined, 200, "DELETE");
  await api("/rag/ask", student, query, 409);
  assert.equal(await NoteChunk.countDocuments(),0);
});
