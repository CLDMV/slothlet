// What the prototype answers. Usage: node k-answers.mjs next=<plain bafb107b3> k=<prototype tree>
import path from "node:path"; import { mkdirSync, rmSync, writeFileSync } from "node:fs"; import { pathToFileURL } from "node:url"; import { spawnSync } from "node:child_process";
const arg = (n) => path.resolve(process.argv.find((a) => a.startsWith(n + "=")).slice(n.length + 1));
if (!process.env.KA) {
	const got = {}; const variants = [["next", arg("next"), ""], ["strict", arg("k"), "strict"], ["K file", arg("k"), "file"], ["K folder", arg("k"), "place"], ["K module", arg("k"), "module"]];
	for (const [label, tree, k] of variants) for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) {
		const r = spawnSync(process.execPath, ["--conditions=slothlet-dev", new URL(import.meta.url).pathname], { env: { ...process.env, KA: `${mode}/${runtime}`, KT: tree, SLOTHLET_K: k }, encoding: "utf8", timeout: 120000 });
		const line = r.stdout.split("\n").find((l) => l.startsWith("ROWS ")); const rows = line ? JSON.parse(line.slice(5)) : { "(child failed)": r.stderr.slice(-900) };
		for (const [row, v] of Object.entries(rows)) ((got[row] ??= {})[label] ??= new Map()).set(v, [...(got[row][label]?.get(v) ?? []), `${mode}/${runtime}`]);
	}
	for (const [row, by] of Object.entries(got)) { console.log(row); for (const [label] of variants) if (by[label]) console.log(`    ${label.padEnd(9)} ` + [...by[label]].map(([v, m]) => v + (by[label].size > 1 ? ` [${m.join(" ")}]` : "")).join("  |  ")); }
	process.exit(0);
}
const [mode, runtime] = process.env.KA.split("/"), TREE = process.env.KT, dir = path.join(TREE, "tmp", `ka-${process.pid}`);
const S = `import { self } from "@cldmv/slothlet/runtime";\n`;
const start = (store) => S + `let ctx = null; export async function start() { ctx = { user: "none" }; await self.${store}.put(ctx); return 1; }
export function mine() { return ctx.user; } export async function touchAll() { await self.users.each((u) => self.users.touch(u)); return 1; } export async function seenHere() { return (await self.${store}.get()) === ctx; }\n`;
const current = (store) => S + `export async function login() { const c = await self.${store}.get(); c.user = "ann"; return 1; } export async function rename() { const u = await self.users.get(); u.name = "temp"; return u.name; }\n`;
const files = {
	"api/queue/queue.mjs": `let list = []; export function add(j) { list.push(j); } export function next() { return list[0]; } export function all() { return list; } export function reset() { list = []; }\n`,
	"api/jobs/jobs.mjs": S + `export async function go() { const job = { id: 7, done: false }; await self.queue.add(job); const n = await self.queue.next(); n.done = true; return "job.done " + job.done + ", same " + (n === job); }
export async function includes() { const job = { id: 8 }; await self.queue.add(job); return (await self.queue.all()).includes(job); }\n`,
	"api/users/users.mjs": `const list = [{ name: "seven" }]; export function each(cb) { return Promise.all(list.map(cb)); } export function touch(u) { return u.name; } export function get() { return list[0]; } export function name() { return list[0].name; } export function reset() { list[0].name = "seven"; }\n`,
	"api/report/report.mjs": S + `export async function go() { await self.users.each((u) => self.users.touch(u)); const u = await self.users.get(); u.name = "temp"; return u.name; } export async function plain() { const u = await self.users.get(); u.name = "temp"; return u.name; }\n`,
	"api/store/store.mjs": `let kept = null; export function put(v) { kept = v; } export function get() { return kept; } export function user() { return kept.user; } export function echo(v) { return v; }\n`,
	"api/session/start.mjs": start("store"), "api/session/current.mjs": current("store"),
	"ext/start.mjs": start("store"), "ext/current.mjs": current("store"), "ext/deep/login.mjs": current("store"),
	"api/owner/owner.mjs": S + `const mine = { n: 1 }; const all = [mine]; export function fn() { return () => self.log.put(mine); } export function bound() { return self.log.put.bind(null, mine); } export function list() { return all; } export async function listed() { await self.log.put(mine); const l = await self.owner.list(); l[0].n = 5; return l[0].n; } export function n() { return mine.n; } export function reset() { mine.n = 1; }\n`,
	"api/log/log.mjs": `let last = null; export function put(v) { last = v; } export function get() { return last; }\n`,
	"api/runner/runner.mjs": S + `export async function go(which) { const f = await self.owner[which](); await f(); const o = await self.log.get(); o.n = 5; return o.n; }\n`,
	"api/third/third.mjs": S + `export async function change() { const k = await self.store.get(); k.user = "third"; return k.user; } export function forward(v) { return self.store.put(v); } export async function echo() { const o = {}; return (await self.store.echo(o)) === o; }\n`
};
for (const [n, t] of Object.entries(files)) { const f = path.join(dir, n); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, t); }
const slothlet = (await import(pathToFileURL(path.join(TREE, "index.mjs")).href)).default; const out = {};
const api = await slothlet({ base: path.join(dir, "api"), mode, runtime, silent: true }); await api.slothlet.api.add("ext", path.join(dir, "ext"));
for (const n of ["queue", "jobs", "users", "report", "store", "session", "third", "owner", "log", "runner", "ext"]) await api[n]; await api.ext.deep; await api.session.start.mine; await api.ext.start.mine; await api.queue.reset(); await api.users.name(); await api.store.put(null); await api.store.get();
const full = (fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn });
const leaf = (node, name) => (typeof node[name] === "function" ? node[name] : null);
const row = async (name, f) => { await api.users.reset(); await api.queue.reset(); await api.owner.reset(); try { out[name] = String(await Promise.race([f(), new Promise((r) => setTimeout(r, 5000, "TIMEOUT"))])); } catch (e) { out[name] = `throws ${e?.code ?? e?.message}`; } };
await row("jobs/queue: next().done = true", () => full(() => api.jobs.go())); await row("jobs/queue: all().includes(job)", () => full(() => api.jobs.includes()));
await row("users.each -> touch(u) -> get().name = : the instance then reads", async () => { await full(() => api.report.go()); return api.users.name(); });
await row("control: the same without touch(u)", async () => { await full(() => api.report.plain()); return api.users.name(); });
await row("#1368: api.store.put(req), another module changes it: the host reads", async () => { const req = { user: "none" }; await full(async () => { await api.store.put(req); await api.third.change(); }); return req.user; });
await row("#1368 through the run's view", async () => { const req = { user: "none" }; await api.slothlet.context.run.self({}, async (v) => { await v.store.put(req); await v.third.change(); }); return req.user; });
await row("#1368 forwarded by a module", async () => { const req = { user: "none" }; await full(async () => { await api.third.forward(req); await api.third.change(); }); return req.user; });
await row("echo(o) === o, a module's call", () => full(() => api.third.echo()));
for (const which of ["fn", "bound"]) await row(`gap 4, ${which === "fn" ? "a function" : "a bound function"} one module returns, another runs: the instance then reads`, async () => { await full(() => api.runner.go(which)); return api.owner.n(); });
await row("a module passes its own object on, then writes it through its own list: the instance then reads", async () => { await full(() => api.owner.listed()); return api.owner.n(); });
// The api flattens start.mjs's named exports under session.start / ext.start.
for (const at of ["session", "ext"]) {
	await row(`${at}: start.mjs puts ctx, start.mjs reads it: same object`, () => full(async () => { await api[at].start.start(); return api[at].start.seenHere(); }));
	await row(`${at}: start.mjs puts ctx, current.mjs sets user: start's ctx.user, the store's user`, () => full(async () => { await api[at].start.start(); await api[at].current.login(); return `${await api[at].start.mine()}, ${await api.store.user()}`; }));
	await row(`${at}: start.mjs passes each(u) back, current.mjs renames get(): the instance then reads`, async () => { await full(async () => { await api[at].start.touchAll(); await api[at].current.rename(); }); return api.users.name(); });
}
await row("ext: start.mjs puts ctx, deep/login.mjs sets user: start's ctx.user, the store's user", () => full(async () => { await api.ext.start.start(); await api.ext.deep.login.login(); return `${await api.ext.start.mine()}, ${await api.store.user()}`; }));
// Last: from here on `api` has returned the object, which versions 2 and 3 remember.
await row("gap 3: the host reads an object before the run, gives it back through the view: the instance then reads", async () => { const u = await api.users.get(); await api.slothlet.context.run.self({}, async (v) => { await v.users.touch(u); await v.report.plain(); }); return api.users.name(); });
if (process.env.KDEBUG) console.error(JSON.stringify(globalThis.__K?.stats));
await Promise.race([Promise.resolve(api.slothlet.shutdown()).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]); rmSync(dir, { recursive: true, force: true }); writeFileSync(1, "ROWS " + JSON.stringify(out) + "\n"); process.exit(0);
