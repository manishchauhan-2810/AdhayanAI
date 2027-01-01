import client from "./client";

export async function loadPdf(fileId, signal) {
  const { data } = await client.get("/notes/file/" + fileId, { responseType: "blob", signal });
  return URL.createObjectURL(data);
}

export async function downloadPdf(note) {
  try {
    const url = await loadPdf(note.fileId);
    const link = document.createElement("a");
    link.href = url;
    link.download = note.title + ".pdf";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch { alert("Could not download this PDF. Refresh the notes and try again."); }
}

