// Nested runs and runs open at the same time: the host's object, under the rule with the second read's changes.
import { repro } from "./_harness.mjs";
const S = `import { self } from "@cldmv/slothlet/runtime";\n`;
const files = {
	"api/queue/queue.mjs": `let l = null; export function add(j) { l = j; } export function next() { return l; } export function isDone() { return l.done; } export function all() { return [l]; }\n`,
	"api/worker/worker.mjs": S + `export async function work() { (await self.queue.next()).done = true; } export async function deep() { (await self.queue.next()).result.ok = true; } export function handle(j) { j.done = true; }\n`,
	"api/jobs/jobs.mjs": S + `const mk = () => ({ done: false, result: { ok: false } });
export async function own() { const j = mk(); await self.queue.add(j); await self.worker.work(); return j.done; } export async function again() { const j = mk(); await self.queue.add(j); await self.worker.work(); return (await self.queue.next()).done; }
export async function list() { const j = mk(); await self.queue.add(j); await self.worker.work(); return (await self.queue.all())[0].done; } export async function ask() { const j = mk(); await self.queue.add(j); await self.worker.work(); return self.queue.isDone(); }
export async function direct() { const j = mk(); await self.worker.handle(j); return j.done; } export async function deepOwn() { const j = mk(); await self.queue.add(j); await self.worker.deep(); return j.result.ok; } export async function deepAgain() { const j = mk(); await self.queue.add(j); await self.worker.deep(); return (await self.queue.next()).result.ok; }
export async function before() { const j = mk(); await self.queue.add(j); await self.queue.next(); await self.worker.work(); return j.done; }\n`,
	"api/look/look.mjs": S + `export async function go() { const j = { done: false }; await self.queue.add(j); await self.worker.work(); return self.look2.read(); }\n`, "api/look2/look2.mjs": S + `export async function read() { return (await self.queue.next()).done; }\n`,
	"api/two/two.mjs": `let l = null; export function take(v) { l = v; } export function last() { return l; }\n`,
	"api/data/data.mjs": S + `const priv = { n: 1 }; let kept = null; export function getPriv() { return priv; } export function privN() { return priv.n; } export function keep(v) { kept = v; } export function getKept() { return kept; } export function echo(v) { return v; } export function box(v) { return { x: v }; } export function call(cb) { return cb(); }
export async function byApi(api) { await api.two.take(priv); } export async function nest(api) { await api.slothlet.context.run.self({}, async (v) => { await v.two.take(priv); await v.user.setLast(); }); } export async function bySelf() { await self.two.take(priv); }\n`,
	"api/user/user.mjs": S + `export async function setKept() { const k = await self.data.getKept(); k.n = 5; return k.n; } export async function setPriv() { const k = await self.data.getPriv(); k.n = 5; return k.n; } export async function setLast() { const k = await self.two.last(); k.n = 5; return k.n; }\n` };
const expected = {}, how = ["view", "api"];
for (const h of how) Object.assign(expected, { [`${h}: two runs open at once, each host passes the same object`]: "5 5", [`${h}: nested host passes o, a nested module writes`]: "host reads 5", [`${h}: outer host passes o, a nested module writes what data kept`]: "host reads 1", [`${h}: both hosts pass o, a nested module writes`]: "host reads 5" });
Object.assign(expected, { "nested: a module passes its own object, another writes": "instance 1", "nested: the outer host's read object passed back, nested module writes": "instance 1", "nested host is a module, passes its own object": "instance 1" });
await repro(import.meta.url, { files, expected, async probe({ load, row }) {
	const ready = async () => { const api = await load(); for (const n of ["two", "data", "user"]) await api[n]; await api.two.last(); await api.data.privN(); return api; };
	const V = (api, fn) => api.slothlet.context.run.self({}, fn);
	for (const h of how) { const on = (v, api) => (h === "view" ? v : api);
		const host = (n, f) => row(`${h}: ${n}`, async () => { const api = await ready(), o = { n: 1 }; await f(api, o); return `host reads ${o.n}`; });
		await row(`${h}: two runs open at once, each host passes the same object`, async () => { const api = await ready(), o = { n: 1 }, got = []; let go; const gate = new Promise((r) => { go = r; });
			const one = V(api, async (v) => { await on(v, api).two.take(o); await gate; await on(v, api).user.setLast(); got[0] = o.n; }); const two = V(api, async (v) => { await on(v, api).data.keep(o); await on(v, api).user.setKept(); got[1] = o.n; o.n = 1; }); await two; go(); await one; return got.join(" "); });
		await host("nested host passes o, a nested module writes", (api, o) => V(api, () => V(api, async (v) => { await on(v, api).data.keep(o); await on(v, api).user.setKept(); })));
		await host("outer host passes o, a nested module writes what data kept", (api, o) => V(api, async (v) => { await on(v, api).data.keep(o); await V(api, async (w) => { await on(w, api).user.setKept(); }); }));
		await host("both hosts pass o, a nested module writes", (api, o) => V(api, async (v) => { await on(v, api).two.take(o); await V(api, async (w) => { await on(w, api).data.keep(o); await on(w, api).user.setKept(); }); })); }
	const inst = (n, f) => row(n, async () => { const api = await ready(); await f(api); return `instance ${await api.data.privN()}`; });
	await inst("nested: a module passes its own object, another writes", (api) => V(api, () => V(api, async (v) => { await v.data.bySelf(); await v.user.setLast(); })));
	await inst("nested: the outer host's read object passed back, nested module writes", (api) => V(api, async (v) => { const p = await v.data.getPriv(), q = await api.data.getPriv(); await V(api, async (w) => { await w.data.keep(q); await w.user.setPriv(); await w.two.take(p); await w.user.setLast(); }); }));
	await inst("nested host is a module, passes its own object", (api) => V(api, async (v) => { await v.data.nest(api); }));
} });
