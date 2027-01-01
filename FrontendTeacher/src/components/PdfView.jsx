import { useEffect, useRef, useState } from "react";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import client from "../client";

function Page({ pdf, number }) {
  const canvas = useRef(null);
  const [status, setStatus] = useState("loading");
  useEffect(() => {
    let disposed = false;
    let render;
    async function draw() {
      const page = await pdf.getPage(number);
      if (disposed) return;
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(1650 / base.width, 2400 / base.height, 3);
      const viewport = page.getViewport({ scale });
      const element = canvas.current;
      element.width = Math.ceil(viewport.width);
      element.height = Math.ceil(viewport.height);
      render = page.render({ canvas: element, viewport });
      await render.promise;
      if (!disposed) setStatus("ready");
    }
    draw().catch(() => { if (!disposed) setStatus("failed"); });
    return () => { disposed = true; render?.cancel(); };
  }, [pdf, number]);
  return <div className="flex-1 min-h-0 overflow-auto bg-gray-200 p-2 sm:p-5">
    {status === "loading" && <p role="status">Rendering page {number}…</p>}
    {status === "failed" && <p role="alert">Preview unavailable. Download the PDF to view this page.</p>}
    <canvas ref={canvas} data-status={status} aria-label={`PDF page ${number}`}
      className="block mx-auto w-full max-w-4xl h-auto shadow-md bg-white" />
  </div>;
}

export default function PdfView({ fileId, page = 1 }) {
  const [pdf, setPdf] = useState(null);
  const [url, setUrl] = useState("");
  const [number, setNumber] = useState(page);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let job;
    let localUrl;
    async function load() {
      const { data } = await client.get("/notes/file/" + fileId, {
        responseType: "blob", signal: controller.signal
      });
      if (controller.signal.aborted) return;
      localUrl = URL.createObjectURL(data);
      setUrl(localUrl);
      const [reader, bytes] = await Promise.all([import("pdfjs-dist/build/pdf.mjs"), data.arrayBuffer()]);
      if (controller.signal.aborted) return;
      reader.GlobalWorkerOptions.workerSrc = workerUrl;
      job = reader.getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: true });
      const document = await job.promise;
      if (!controller.signal.aborted) setPdf(document);
    }
    load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      job?.destroy();
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [fileId]);

  return <div className="flex flex-col h-full">
    <div className="flex flex-wrap justify-between items-center gap-3 px-4 py-2 bg-gray-50 text-sm">
      {pdf && <div className="flex gap-3 items-center">
        <button disabled={number <= 1} className="disabled:opacity-40 text-purple-800 cursor-pointer"
          onClick={() => setNumber(n => n - 1)}>Previous</button>
        <span>{number} / {pdf.numPages}</span>
        <button disabled={number >= pdf.numPages} className="disabled:opacity-40 text-purple-800 cursor-pointer"
          onClick={() => setNumber(n => n + 1)}>Next</button>
      </div>}
      {url && <a href={url} download="class-notes.pdf" className="text-purple-700 underline">Download PDF</a>}
    </div>
    {pdf ? <Page key={number} pdf={pdf} number={number} /> :
      <p role="status" className="p-5">{failed ? "Could not open the PDF." : "Opening PDF…"}</p>}
  </div>;
}
