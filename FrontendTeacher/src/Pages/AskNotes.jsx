import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { BookOpen, FileText, Loader, Search, X } from "lucide-react";
import client from "../client";
import PdfView from "../components/PdfView";

export default function AskNotes() {
  const { id, classId = id } = useParams();
  return <Notebook key={classId} classId={classId} />;
}

function Notebook({ classId }) {
  const [notes, setNotes] = useState(null);
  const [selected, setSelected] = useState("");
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const { data } = await client.get("/notes/classroom/" + classId, { signal: controller.signal });
        setNotes(data.notes);
        if (data.notes.some(n => ["pending", "indexing"].includes(n.indexStatus))) {
          timer = setTimeout(load, 3500);
        }
      } catch {
        if (!controller.signal.aborted) setError("Could not load class notes. Refresh and try again.");
      }
    }
    load();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [classId, refresh]);

  async function ask(event) {
    event.preventDefault();
    if (busy || question.trim().length < 2) return;
    setError("");
    setResult(null);
    setBusy(true);
    try {
      const { data } = await client.post("/rag/ask", {
        classroomId: classId, question: question.trim(), ...(selected && { noteIds: [selected] })
      });
      setResult({ ...data, question });
    } catch (err) {
      setError(err.response?.data?.error || "Couldn't reach the classroom server. Try again.");
    } finally { setBusy(false); }
  }

  const ready = notes?.filter(n => n.indexStatus === "ready") || [];
  return <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] items-start">
    <div className="space-y-5 min-w-0">
      <form onSubmit={ask} className="rounded-2xl border border-purple-100 bg-white p-5 sm:p-7 shadow-sm">
        <div className="flex items-center gap-3 text-purple-800">
          <BookOpen size={24} /><h2 className="text-xl font-semibold">Ask your class notes</h2>
        </div>
        <p className="mt-2 text-sm text-gray-600">Ask one question at a time. Open the cited pages to check the answer.</p>
        <label className="mt-5 block text-sm font-medium text-gray-800">Search in
          <select className="mt-2 block w-full rounded-lg border border-gray-300 p-3 text-sm bg-white"
            value={selected} disabled={busy || !ready.length}
            onChange={e => { setSelected(e.target.value); setResult(null); setError(""); }}>
            <option value="">All ready PDFs ({ready.length})</option>
            {ready.map(n => <option key={n._id} value={n._id}>{n.title}</option>)}
          </select>
        </label>
        <label className="mt-4 block text-sm font-medium text-gray-800">Question
          <textarea rows={3} className="mt-2 w-full resize-y rounded-lg border border-gray-300 p-3 text-base outline-purple-600"
            placeholder="Which concept would you like explained?" value={question} maxLength={1000}
            onChange={e => setQuestion(e.target.value)} disabled={busy} required />
        </label>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-xs text-gray-500">{question.length} / 1000</span>
          <button className="inline-flex items-center gap-2 rounded-lg bg-purple-700 px-5 py-3 text-sm font-medium text-white hover:bg-purple-800 disabled:opacity-50 cursor-pointer disabled:cursor-default"
            disabled={busy || !ready.length || question.trim().length < 2}>
            {busy ? <Loader className="animate-spin" size={17} /> : <Search size={17} />}
            {busy ? "Searching notes…" : "Ask Notes"}
          </button>
        </div>
        {notes && !ready.length && <p className="text-sm mt-4 text-amber-800">No searchable PDFs yet. Wait for indexing or ask the teacher to index a PDF in Notes.</p>}
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      </form>
      <div aria-live="polite">
        {result && <article className="rounded-2xl border border-gray-200 p-5 sm:p-7 bg-white space-y-4 break-words">
          <h3 className="font-semibold text-gray-900">{result.question}</h3>
          <p className="whitespace-pre-wrap text-gray-800 leading-7">{result.answer}</p>
          {result.sources.length > 0 && <h4 className="font-semibold pt-4 border-t border-gray-200">Supporting passages</h4>}
          {result.sources.map(s => <section key={s.number} className="rounded-xl bg-purple-50 p-4">
            <button type="button" onClick={() => setPreview(s)} className="text-left text-sm font-semibold text-purple-800 underline cursor-pointer">
              [{s.number}] {s.title} · Open page {s.page}
            </button>
            <p className="mt-2 text-sm text-gray-700 leading-6">{s.text}</p>
          </section>)}
        </article>}
      </div>
    </div>
    <aside className="rounded-2xl border border-gray-200 p-5 bg-white">
      <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Class PDFs</h3>
        <button disabled={busy} type="button" onClick={() => {setSelected(""); setResult(null); setError(""); setRefresh(n => n + 1);}} className="text-sm text-purple-700 underline cursor-pointer">Refresh</button>
      </div>
      {!notes && !error && <p role="status">Loading…</p>}
      {notes?.length === 0 && <p className="text-gray-600 text-sm mt-3">No files uploaded.</p>}
      {notes?.map(n => <div key={n._id} className="flex gap-2 py-3 border-b border-gray-100 last:border-b-0">
        <FileText size={16} className="text-purple-600 mt-1 shrink-0" />
        <div className="min-w-0"><div className="text-sm font-medium break-words">{n.title}</div>
          <p className="text-xs text-gray-500 mt-1">{n.indexStatus === "ready" ? n.pageCount + " pages · Ready" : n.indexStatus}</p>
        </div>
      </div>)}
    </aside>
    {preview && <div role="dialog" aria-modal="true" aria-label="Source page" className="fixed inset-0 bg-black/60 z-50 p-3 flex justify-center items-center">
      <div className="w-full max-w-5xl bg-white h-[90vh] flex flex-col rounded-xl overflow-hidden">
        <div className="flex justify-between items-center p-4"><span className="truncate">{preview.title} · Page {preview.page}</span>
          <button autoFocus aria-label="Close source" className="p-2 cursor-pointer" onClick={() => setPreview(null)}><X /></button>
        </div><div className="flex-1 min-h-0"><PdfView fileId={preview.fileId} page={preview.page} /></div>
      </div>
    </div>}
  </div>;
}
