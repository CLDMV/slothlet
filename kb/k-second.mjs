// The points of REVIEW-A3.md, "Second read": queue and worker, one host object in several runs, a module that was handed `api`.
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
export async function byApi(api) { await api.two.take(priv); } export async function bySelf() { await self.two.take(priv); }\n`,
	"api/user/user.mjs": S + `export async function setKept() { const k = await self.data.getKept(); k.n = 5; return k.n; } export async function setPriv() { const k = await self.data.getPriv(); k.n = 5; return k.n; } export async function setLast() { const k = await self.two.last(); k.n = 5; return k.n; }\n` };
const expected = {}, jobs = { own: "jobs reads its own variable", again: "jobs reads queue.next().done", list: "jobs reads queue.all()[0].done", ask: "queue answers from what it holds", direct: "passed straight to the worker", deepOwn: "nested change, own variable", deepAgain: "nested change, read back from queue", before: "jobs read it back once before the worker" };
for (const t of Object.values(jobs)) expected[`worker marks the job: ${t}`] = "true"; expected["worker marks the job: a fourth module reads queue.next().done"] = "true";
const H = { "two runs, view": "5 5", "two runs, api": "5 5", "two open at once, view": "5 5", "two open at once, api": "5 5", "passed outside first, api": "5", "passed outside first, view": "5", "echoed outside first, view": "5", "passed outside, box(o).x === o": "true" };
for (const [n, v] of Object.entries(H)) expected[`host object, ${n}`] = v;
const P = { "given in run 1 only, a module writes it in run 2": "host reads 1", "module holding api passes its own object": "instance 1", "the same, host runs it through api": "instance 1", "host callback inside a module's call, through api": "host reads 5", "module's object passed outside, read outside, passed back in a run": "instance 1", "read in run 1, passed back in run 2": "instance 1" }; Object.assign(expected, P);
await repro(import.meta.url, { files, expected, async probe({ load, full, row }) {
	const ready = async () => { const api = await load(); for (const n of ["queue", "worker", "jobs", "look", "look2", "two", "data", "user"]) await api[n]; await api.two.last(); await api.data.privN(); return api; };
	for (const [f, t] of Object.entries(jobs)) await row(`worker marks the job: ${t}`, async () => { const api = await ready(); return String(await full(api, () => api.jobs[f]())); });
	await row("worker marks the job: a fourth module reads queue.next().done", async () => { const api = await ready(); return String(await full(api, () => api.look.go())); });
	const V = (api, fn) => api.slothlet.context.run.self({}, fn);
	const pass = async (api, o, how, wait) => { o.n = 1; await V(api, async (v) => { if (wait) await wait(); await (how === "view" ? v : api).data.keep(o); await (how === "view" ? v : api).user.setKept(); }); return o.n; };
	for (const how of ["view", "api"]) {
		await row(`host object, two runs, ${how}`, async () => { const api = await ready(), o = { n: 1 }; return `${await pass(api, o, how)} ${await pass(api, o, how)}`; });
		await row(`host object, two open at once, ${how}`, async () => { const api = await ready(), o = { n: 1 }; let second; const first = await pass(api, o, how, async () => { second = await pass(api, o, how); o.n = 1; }); return `${second} ${first}`; });
		await row(`host object, passed outside first, ${how}`, async () => { const api = await ready(), o = { n: 1 }; await api.two.take(o); return String(await pass(api, o, how)); });
	}
	await row("host object, echoed outside first, view", async () => { const api = await ready(), o = { n: 1 }; await api.data.echo(o); return String(await pass(api, o, "view")); });
	await row("host object, passed outside, box(o).x === o", async () => { const api = await ready(), o = {}; await api.two.take(o); return V(api, async (v) => String((await v.data.box(o)).x === o)); });
	await row("given in run 1 only, a module writes it in run 2", async () => { const api = await ready(), o = { n: 1 }; await V(api, (v) => v.data.keep(o)); await V(api, (v) => v.user.setKept()); return `host reads ${o.n}`; });
	const inst = (n, f) => row(n, async () => { const api = await ready(); await f(api); return `instance ${await api.data.privN()}`; });
	await inst("module holding api passes its own object", (api) => V(api, async (v) => { await v.data.byApi(api); await v.user.setLast(); })); await inst("the same, host runs it through api", (api) => V(api, async () => { await api.data.byApi(api); await api.user.setLast(); }));
	await row("host callback inside a module's call, through api", async () => { const api = await ready(), o = { n: 1 }; await V(api, async () => { await api.data.call(() => api.two.take(o)); await api.user.setLast(); }); return `host reads ${o.n}`; });
	await inst("module's object passed outside, read outside, passed back in a run", async (api) => { await api.data.bySelf(); const p = await api.data.getPriv(); await V(api, async (v) => { await v.data.keep(p); await v.user.setKept(); }); });
	await inst("read in run 1, passed back in run 2", async (api) => { const p = await V(api, () => api.data.getPriv()); await V(api, async (v) => { await v.data.keep(p); await v.user.setKept(); }); });
} });
