import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { fileURLToPath } from "node:url";
import { Document } from "@langchain/core/documents";
import { fail } from "../middleware/access.js";

const assets = fileURLToPath(new URL("../../", import.meta.resolve("pdfjs-dist/legacy/build/pdf.mjs")));

export async function readPages(buffer) {
  const job = getDocument({
    data: Uint8Array.from(buffer),
    isEvalSupported: false,
    useSystemFonts: true,
    standardFontDataUrl: assets + "standard_fonts/",
    cMapUrl: assets + "cmaps/", cMapPacked: true
  });
  try {
    const pdf = await job.promise;
    if (pdf.numPages > 400) fail(422, "Split this PDF into files of at most 400 pages.");
    const pages = [];
    let length = 0;
    for (let page = 1; page <= pdf.numPages; page++) {
      const source = await pdf.getPage(page);
      const { items } = await source.getTextContent();
      const text = items.map(i => (i.str ?? "") + (i.hasEOL ? "\n" : " ")).join("")
        .replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
      source.cleanup();
      length += text.length;
      if (length > 1200000) fail(422, "This PDF is too long. Split it into smaller files.");
      if (/[\p{L}\p{N}]/u.test(text)) pages.push(new Document({ pageContent: text, metadata: { page } }));
    }
    if (!pages.length) fail(422, "No selectable text. Run OCR on the scanned PDF and upload it again.");
    return { pages, pageCount: pdf.numPages };
  } catch (error) {
    if (error.expose) throw error;
    fail(422, "Cannot read this PDF. Upload an unlocked PDF with selectable text.");
  } finally {
    await job.destroy();
  }
}
