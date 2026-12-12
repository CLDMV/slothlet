// What the A3 fix costs, measured with the scratch prototype (prototype-k.patch) against plain bafb107b3.
// Usage: node bench-a3.mjs next=<plain tree> k=<prototype tree> [ops=4000] [rounds=7] [passes=5]      KONLY=<regex> measures only matching rows. Run it alone in the pod.
// Every variant runs in its own process; the passes rotate through the variants, so drift hits all alike.
// Printed: us per call, the median of the passes' medians (lowest-highest pass). "adds" is against next.
import path from "node:path"; import { mkdirSync, rmSync, writeFileSync } from "node:fs"; import { pathToFileURL } from "node:url"; import { spawnSync } from "node:child_process";
const arg = (n, d) => { const a = process.argv.find((v) => v.startsWith(n + "=")); return a ? a.slice(n.length + 1) : d; };
const median = (l) => l.slice().sort((a, b) => a - b)[l.length >> 1];
if (!process.env.KB) {
	const next = path.resolve(arg("next")), k = path.resolve(arg("k")), passes = Number(arg("passes", 5));
	const variants = [["next", next, {}], ["next again", next, {}], ["strict", k, { SLOTHLET_K: "strict" }], ["keep", k, { SLOTHLET_K: "module" }], ["keep, no lookup outside", k, { SLOTHLET_K: "module", SLOTHLET_K_OUT: "0" }]];
	console.log(`node ${process.version}; ${arg("ops", 4000)} calls x ${arg("rounds", 7)} rounds x ${passes} passes; us per call`);
	for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) {
		const got = new Map(variants.map(([l]) => [l, {}])); const extra = {};
		for (let p = 0; p < passes; p++) for (let i = 0; i < variants.length; i++) {
			const [label, tree, env] = variants[(i + p) % variants.length];
			const r = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", new URL(import.meta.url).pathname], { env: { ...process.env, ...env, KB: `${mode}/${runtime}`, KT: tree, KO: arg("ops", "4000"), KR: arg("rounds", "7") }, encoding: "utf8", timeout: 600000 });
			const line = r.stdout.split("\n").find((l) => l.startsWith("ROWS ")); if (!line) { console.log(`CHILD FAILED ${label}: ${r.stderr.slice(-900)}`); process.exit(1); }
			const o = JSON.parse(line.slice(5)); for (const [n, v] of Object.entries(o.rows)) (got.get(label)[n] ??= []).push(v); extra[label] = o.stats;
		}
		console.log(`\n## ${mode}/${runtime}`);
		for (const name of Object.keys(got.get("next"))) {
			const base = median(got.get("next")[name]); console.log(name);
			for (const [label] of variants) { const l = got.get(label)[name], m = median(l); console.log(`    ${label.padEnd(24)} ${m.toFixed(2).padStart(8)} (${Math.min(...l).toFixed(2)}-${Math.max(...l).toFixed(2)})${label === "next" ? "" : `   adds ${(m - base).toFixed(2)} (${(((m - base) / base) * 100).toFixed(0)}%)`}`); }
		}
		console.log("counters " + JSON.stringify(extra));
	}
	process.exit(0);
}
const [mode, runtime] = process.env.KB.split("/"), TREE = process.env.KT, OPS = Number(process.env.KO), ROUNDS = Number(process.env.KR), dir = path.join(TREE, "tmp", `kb-${process.pid}`);
const S = `import { self } from "@cldmv/slothlet/runtime";\n`;
const files = {
	"api/data/data.mjs": `const same = { n: 1 }; export function none() { return 1; } export function take(v) { return v ? 1 : 0; } export function fresh() { return { n: 1 }; } export function kept() { return same; } export async function later(v) { return v; } export async function made() { return { n: 1 }; }\n`,
	"api/queue/queue.mjs": `let last = null; export function add(j) { last = j; } export function next() { return last; }\n`,
	"api/user/user.mjs": S + `let sink = 0; const seen = { a: 1 };
export function none(n) { for (let i = 0; i < n; i++) sink += self.data.none(); return sink; } export function fresh(n) { for (let i = 0; i < n; i++) sink += self.data.take({ a: i }); return sink; }
export function same(n) { for (let i = 0; i < n; i++) sink += self.data.take(seen); return sink; } export function got(n) { for (let i = 0; i < n; i++) sink += self.data.kept().n; return sink; }
export async function later(n) { for (let i = 0; i < n; i++) sink += (await self.data.later({ a: i })).a; return sink; }
export function jobs(n) { for (let i = 0; i < n; i++) { const job = { id: i, done: false }; self.queue.add(job); self.queue.next().done = true; sink += job.done ? 1 : 0; } return sink; }\n`
};
for (const [n, t] of Object.entries(files)) { const f = path.join(dir, n); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, t); }
const slothlet = (await import(pathToFileURL(path.join(TREE, "index.mjs")).href)).default; const rows = {}; let sink = 0;
const api = await slothlet({ base: path.join(dir, "api"), mode, runtime, silent: true }); await api.data; await api.user; await api.queue; await api.user.none(1); await api.user.fresh(1); await api.queue.next();
const only = process.env.KONLY ? new RegExp(process.env.KONLY) : null;
const measure = async (all) => { const group = only ? all.filter(([n]) => only.test(n)) : all; if (group.length === 0) return; const t = group.map(() => []); for (let r = -1; r < ROUNDS; r++) for (let k = 0; k < group.length; k++) { const j = (k + r + 1) % group.length; globalThis.gc(); const s = process.hrtime.bigint(); await group[j][1](); if (r >= 0) t[j].push(Number(process.hrtime.bigint() - s) / OPS / 1000); } group.forEach(([n], j) => { rows[n] = median(t[j]); }); };
const loop = (f) => () => { for (let i = 0; i < OPS; i++) f(i); }; const loopA = (f) => async () => { for (let i = 0; i < OPS; i++) await f(i); };
const same = { a: 1 };
const host = (tag, d) => [[`${tag}, f()`, loop(() => { sink += d.none(); })], [`${tag}, f({ a: 1 }), new object`, loop((i) => { sink += d.take({ a: i }); })], [`${tag}, f(same object)`, loop(() => { sink += d.take(same); })], [`${tag}, returns a new object`, loop(() => { sink += d.fresh().n; })], [`${tag}, returns the same object`, loop(() => { sink += d.kept().n; })], [`${tag}, await f({ a: 1 })`, loopA(async (i) => { sink += (await d.later({ a: i })).a; })], [`${tag}, await returns a new object`, loopA(async () => { sink += (await d.made()).n; })]];
const mod = (tag) => [[`${tag}, module calls f()`, () => api.user.none(OPS)], [`${tag}, module calls f({ a: 1 }), new object`, () => api.user.fresh(OPS)], [`${tag}, module calls f(same object)`, () => api.user.same(OPS)], [`${tag}, module reads what another returns`, () => api.user.got(OPS)], [`${tag}, module awaits f({ a: 1 })`, () => api.user.later(OPS)], [`${tag}, jobs/queue: add(new job), next().done = true`, () => api.user.jobs(OPS)]];
await measure([...host("no run open: host", api.data), ...mod("no run open")]);
let release; const gate = new Promise((r) => { release = r; }); const other = api.slothlet.context.run({}, () => gate);
await measure([...host("outside, a run open: host", api.data), ...mod("outside, a run open")]); release(); await other;
await api.slothlet.context.scope({ context: {}, isolation: "full", fn: async () => { await measure([...mod("IN A RUN"), ...host("IN A RUN: host through api", api.data)]); } });
await api.slothlet.context.run.self({}, async (v) => { await v.data; await measure(host("IN A RUN: host through the view", v.data)); });
await Promise.race([Promise.resolve(api.slothlet.shutdown()).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]); rmSync(dir, { recursive: true, force: true }); if (!Number.isFinite(sink)) console.error("sink");
writeFileSync(1, "ROWS " + JSON.stringify({ rows, stats: globalThis.__K?.stats ?? null }) + "\n"); process.exit(0);
