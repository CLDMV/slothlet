// The cost for the question: plain bafb107b3 against the prototype under strict and under keep.
// Usage: node bench-cost.mjs next=<plain tree> k=<prototype tree> [ops=3000] [rounds=9]
// One round = one process per tree, taken in turn (the order rotates). A process measures every row 5 times and gives its median.
import path from "node:path"; import { mkdirSync, rmSync, writeFileSync } from "node:fs"; import { pathToFileURL } from "node:url"; import { spawnSync } from "node:child_process";
const arg = (n, d) => { const a = process.argv.find((v) => v.startsWith(n + "=")); return a ? a.slice(n.length + 1) : d; }; const median = (l) => l.slice().sort((a, b) => a - b)[l.length >> 1];
if (!process.env.KC) {
	const sh = (...a) => spawnSync(a[0], a.slice(1), { stdio: "inherit" }); if (!process.env.KQ) sh("bash", "kb/fourth-read.sh");
	const next = path.resolve(arg("next")), k = path.resolve("kb/any") /* the rule with the second read's changes */, rounds = 7;
	const trees = [["next", next, ""], ["next again", next, ""], ["strict", k, "strict"], ["keep", k, "module"], ["strict+warn", k, "strict", "1"], ["fresh", k, "fresh"]]; console.log(`node ${process.version}, ${arg("ops", 3000)} calls, ${rounds} rounds; us per call: median (lowest-highest round)`);
	for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) {
		const got = {};
		for (let r = 0; r < rounds; r++) for (let i = 0; i < trees.length; i++) {
			const [label, tree, rule, warn] = trees[(i + r) % trees.length]; const c = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", new URL(import.meta.url).pathname], { env: { ...process.env, KC: `${mode}/${runtime}`, KT: tree, KO: arg("ops", "3000"), SLOTHLET_K: rule, SLOTHLET_K_WARN: warn ?? "" }, encoding: "utf8", timeout: 300000 });
			const line = c.stdout.split("\n").find((l) => l.startsWith("ROWS ")); if (!line) { console.log(`CHILD FAILED ${label}: ${c.stderr.slice(-900)}`); process.exit(1); }
			for (const [n, v] of Object.entries(JSON.parse(line.slice(5)))) ((got[n] ??= {})[label] ??= []).push(v);
		}
		console.log(`\n## ${mode}/${runtime}`);
		for (const [n, by] of Object.entries(got)) { const base = median(by.next); console.log(n); for (const [label] of trees) { const l = by[label], m = median(l); console.log(`    ${label.padEnd(24)} ${m.toFixed(2).padStart(8)} (${Math.min(...l).toFixed(2)}-${Math.max(...l).toFixed(2)})${label === "next" ? "" : `   adds ${(m - base).toFixed(2)}`}`); } }
	}
	console.log("=== COST DONE"); sh(process.execPath, "kb/bench-size.mjs", "rounds=5");
	process.exit(0);
}
const [mode, runtime] = process.env.KC.split("/"), TREE = process.env.KT, OPS = Number(process.env.KO), dir = path.join(TREE, "tmp", `kc-${process.pid}`);
const files = { "api/data/data.mjs": `export const obj = { x: 1 }; export function none() { return 1; } export function take(v) { return v ? 1 : 0; } export function fresh() { return { n: 1 }; }\n`,
	"api/user/user.mjs": `import { self } from "@cldmv/slothlet/runtime"; let s = 0;
export function call(n) { for (let i = 0; i < n; i++) s += self.data.none(); return s; } export function read(n) { for (let i = 0; i < n; i++) s += self.data.obj.x; return s; }
export function ret(n) { for (let i = 0; i < n; i++) s += self.data.fresh().n; return s; } export function pass(n) { for (let i = 0; i < n; i++) s += self.data.take({ a: i }); return s; }\nexport async function hang(p) { await p; return 1; }\n` };
for (const [n, t] of Object.entries(files)) { const f = path.join(dir, n); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, t); }
const slothlet = (await import(pathToFileURL(path.join(TREE, "index.mjs")).href)).default; const rows = {}; let sink = 0;
const api = await slothlet({ base: path.join(dir, "api"), mode, runtime, silent: true }); await api.data; await api.data.obj; await api.user; for (const f of ["call", "read", "ret", "pass"]) await api.user[f](50);
const run = (fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn }); await run(() => api.user.call(50));
const measure = async (group, ops = OPS) => { const t = group.map(() => []); for (let r = -1; r < 5; r++) for (let k = 0; k < group.length; k++) { globalThis.gc(); const s = process.hrtime.bigint(); await group[k][1](ops); if (r >= 0) t[k].push(Number(process.hrtime.bigint() - s) / ops / 1000); } group.forEach(([n], k) => { rows[n] = median(t[k]); }); };
const host = (f) => (n) => { for (let i = 0; i < n; i++) sink += f(i); };
const set = (at) => [[`${at}: module calls another`, (n) => api.user.call(n)], [`${at}: module reads a property`, (n) => api.user.read(n)], [`${at}: module's call returns an object`, (n) => api.user.ret(n)], [`${at}: module passes a new object`, (n) => api.user.pass(n)],
	[`${at}: host calls`, host(() => api.data.none())], [`${at}: host reads a property`, host(() => api.data.obj.x)], [`${at}: host's call returns an object`, host(() => api.data.fresh().n)], [`${at}: host passes a new object`, host((i) => api.data.take({ a: i }))]];
await measure(set("outside")); await run(() => measure(set("in a full run")));
{ let end; const p = new Promise((r) => { end = r; }), w = api.user.hang(p); await run(() => measure(set("in a full run, another call waiting").filter(([n]) => n.endsWith(": host calls") || n.includes("passes a new")))); end(); await w; }
await measure([["open and close a full run, empty", async (n) => { for (let i = 0; i < n; i++) sink += await run(() => 1); }], ["open and close a full run, with one module call", async (n) => { for (let i = 0; i < n; i++) await run(() => api.user.pass(1)); }]], Math.max(100, Math.floor(OPS / 10)));
await Promise.race([Promise.resolve(api.slothlet.shutdown()).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]); rmSync(dir, { recursive: true, force: true }); if (!Number.isFinite(sink)) console.error("sink"); writeFileSync(1, "ROWS " + JSON.stringify(rows) + "\n"); process.exit(0);
