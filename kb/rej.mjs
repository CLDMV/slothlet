import path from "node:path"; import { mkdirSync, writeFileSync, rmSync } from "node:fs";
const dir = path.resolve("tmp/rj-" + process.pid); mkdirSync(dir + "/api/a", { recursive: true }); writeFileSync(dir + "/api/a/a.mjs", "export async function bad() { throw new Error('x'); }");
let n = 0; process.on("unhandledRejection", () => n++); const s = (await import(path.resolve("index.mjs"))).default;
for (const runtime of ["async", "live"]) { const api = await s({ base: dir + "/api", silent: true, runtime }); await api.a; n = 0; api.a.bad(); await new Promise((r) => setTimeout(r, 50)); const dropped = n; n = 0; await api.a.bad().catch(() => {}); await new Promise((r) => setTimeout(r, 50)); console.log(runtime, "dropped:", dropped, "caught:", n); }
rmSync(dir, { recursive: true, force: true }); process.exit(0);
