import { useState } from "react";
import { X } from "lucide-react";
import client from "../client";

export default function QuestionBank({ note }) {
  const [open, setOpen] = useState(false);
  const [questions, setQuestions] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(generate) {
    setOpen(true);
    setBusy(true);
    setError("");
    try {
      if (generate) {
        const { data } = await client.post("/question-bank/generate", { noteId: note._id });
        setQuestions(data.questionBank.questions);
      } else {
        const { data } = await client.get("/question-bank/" + note._id);
        setQuestions(data.questions);
      }
    } catch (err) {
      if (!generate && err.response?.status === 404) setQuestions([]);
      else setError(err.response?.data?.error || "Could not load practice questions.");
    } finally { setBusy(false); }
  }

  return <>
    <button className="text-purple-700 underline cursor-pointer" onClick={() => load(false)}>Question bank</button>
    {open && <div role="dialog" aria-modal="true" aria-label="Question bank" className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4 text-gray-900 text-sm">
      <div className="bg-white max-h-[85vh] max-w-2xl w-full overflow-y-auto rounded-xl p-6">
        <div className="flex justify-between gap-3 mb-4">
          <h3 className="font-semibold text-lg">Practice questions · {note.title}</h3>
          <button onClick={() => setOpen(false)} aria-label="Close" className="cursor-pointer"><X /></button>
        </div>
        {error && <p role="alert" className="text-red-700 mb-3">{error}</p>}
        {busy ? <p role="status">Preparing questions…</p> : <>
          {!questions?.length && <p className="mb-3">Create 10 easy, 10 medium and 10 hard questions for teacher review.</p>}
          <button className="bg-purple-700 text-white rounded-lg px-4 py-2 mb-4 cursor-pointer"
            onClick={() => { if (!questions?.length || confirm("Replace this question bank?")) load(true); }}>
            {questions?.length ? "Regenerate 30 questions" : "Generate 30 questions"}
          </button>
          <ol className="list-decimal pl-5 space-y-3">
            {questions?.map(q => <li key={q._id}>{q.question}
              <div className="text-xs text-purple-700 mt-1">{q.type} · {q.marks} marks {q.source?.page && "· Page " + q.source.page}</div>
            </li>)}
          </ol>
        </>}
      </div>
    </div>}
  </>;
}
