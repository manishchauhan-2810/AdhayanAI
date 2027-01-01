import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13)) throw Error("Use Node.js 24 LTS or Node.js 22.13+.");
if (!existsSync("Backend/.env")) {
  const template = readFileSync("Backend/.env.example", "utf8");
  writeFileSync("Backend/.env", template.replace("replace-me", randomBytes(48).toString("hex")), { flag: "wx", mode: 0o600 });
  console.log("Created Backend/.env with a private JWT secret.");
}
for (const cwd of ["Backend", "FrontendStudent", "FrontendTeacher"]) {
  console.log("Installing", cwd);
  execFileSync(process.execPath, [process.env.npm_execpath, "ci", "--no-audit", "--no-fund"], { cwd, stdio: "inherit", env: { ...process.env, ONNXRUNTIME_NODE_INSTALL_CUDA: "skip" } });
}
execFileSync(process.execPath, ["scripts/prepare-model.js"], { cwd: "Backend", stdio: "inherit" });
console.log("Set GROQ_API_KEY and check MONGODB_URI in Backend/.env. Start MongoDB and run npm run dev.");
