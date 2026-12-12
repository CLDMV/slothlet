import path from "node:path"; import { mkdirSync, writeFileSync, rmSync } from "node:fs"; const dir = path.resolve("tmp/g3-" + process.pid); const S = `import { self } from "@cldmv/slothlet/runtime";\n`;
const files = { "api/users/users.mjs": `const l = [{ name: "seven" }]; export function touch(u) { return u.name; } export function get() { return l[0]; } export function name() { return l[0].name; }`, "api/report/report.mjs": S + `export async function plain() { const u = await self.users.get(); u.name = "temp"; return u.name; }` };
for (const [n, t] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, n)), { recursive: true }); writeFileSync(path.join(dir, n), t); }
const s = (await import(path.resolve("index.mjs"))).default; const api = await s({ base: dir + "/api", silent: true }); const u = await api.users.get();
for (const how of ["view", "api"]) { await api.slothlet.context.run.self({}, async (v) => { await (how === "view" ? v : api).users.touch(u); await v.report.plain(); }); console.log(how, await api.users.name(), JSON.stringify(globalThis.__K.stats)); u.name = "seven"; }
rmSync(dir, { recursive: true, force: true }); process.exit(0);
