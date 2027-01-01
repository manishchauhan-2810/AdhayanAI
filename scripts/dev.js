import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

if (!existsSync("Backend/.env")) throw Error("Run npm run setup first.");
const children = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) if (child.exitCode == null) child.kill();
}
for (const cwd of ["Backend", "FrontendStudent", "FrontendTeacher"]) {
  const entry = cwd === "Backend" ? "index.js" : "node_modules/vite/bin/vite.js";
  const child = spawn(process.execPath, [entry], { cwd, stdio: "inherit" });
  children.push(child);
  child.on("error", error => { console.error(cwd, error.message); stop(1); });
  child.on("exit", code => stop(code ?? 0));
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
