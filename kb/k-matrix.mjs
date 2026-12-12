// The queue, A, B and the two-request leak, for each isolation: no option given, full, partial (per call), partial (the instance's own setting).
import { repro } from "./_harness.mjs"; 
const S = `import { self } from "@cldmv/slothlet/runtime";\n`;
const files = { "api/queue/queue.mjs": `let list = []; export function add(j) { list.push(j); } export function next() { return list[list.length - 1]; } export function open() { return list.filter((j) => !j.done).length; }\n`,
	"api/worker/worker.mjs": S + `export async function work() { (await self.queue.next()).done = true; }\n`, "api/data/data.mjs": `export const obj = { x: 7 };\n`,
	"api/jobs/jobs.mjs": S + `const add = async () => { const j = { done: false }; await self.queue.add(j); return j; }; export async function queue() { await add(); await self.worker.work(); return (await self.queue.open()) === 0; } export async function a() { const j = await add(); (await self.queue.next()).done = true; return j.done; } export async function b() { await add(); await self.worker.work(); return (await self.queue.next()).done; } export async function own() { const j = await add(); await self.worker.work(); return j.done; } export async function add1() { await add(); } export async function node() { self.data.obj.x = 5; return self.data.obj.x; }\n`,
	"api/users/users.mjs": `const u = { name: "Ann" }; export function get() { return u; } export function each(cb) { cb(u); } export function touch(v) { return v.name; }\n`,
	"api/report/report.mjs": S + `export async function go() { await self.users.each((u) => self.users.touch(u)); (await self.users.get()).name = "temp"; } export async function plain() { (await self.users.get()).name = "temp"; } export async function show() { return (await self.users.get()).name; }\n` };
const hows = ["no option", "full", "partial per call", "partial on the instance"], expected = {};
const rows = { queue: "QUEUE: the queue's own list is empty", a: "A: own variable after taking it out again", b: "B: asks again after worker", own: "own variable after worker" };
for (const h of hows) { for (const t of Object.values(rows)) expected[`${h}: ${t}`] = "true"; expected[`${h}: QUEUE, added in run 1, finished in run 2`] = "0 open"; const p = h.startsWith("partial"); expected[`${h}: request 2 reads the user request 1 changed (nothing passed)`] = p ? "temp" : "Ann"; expected[`${h}: the same after each() handed it back`] = p ? "temp" : "Ann"; expected[`${h}: a write to self.data.obj.x reaches the instance`] = p ? "instance 5" : "instance 7"; }
await repro(import.meta.url, { files, expected, async probe({ load, row, mode }) {
	for (const h of hows) {
		const ready = async () => { const api = await load(null, h === "partial on the instance" ? { scope: { isolation: "partial" } } : {}); for (const n of ["queue", "worker", "jobs", "users", "report", "data"]) await api[n]; await api.queue.open(); await api.users.get(); await api.data.obj; return api; };
		const run = (api, fn) => (h === "full" || h === "partial per call" ? api.slothlet.context.scope({ context: {}, isolation: h === "full" ? "full" : "partial", fn }) : api.slothlet.context.run({}, fn));
		for (const [f, t] of Object.entries(rows)) await row(`${h}: ${t}`, async () => { const api = await ready(); return String(await run(api, () => api.jobs[f]())); });
		await row(`${h}: QUEUE, added in run 1, finished in run 2`, async () => { const api = await ready(); await run(api, () => api.jobs.add1()); await run(api, () => api.worker.work()); return `${await api.queue.open()} open`; });
		for (const [f, t] of [["plain", "request 2 reads the user request 1 changed (nothing passed)"], ["go", "the same after each() handed it back"]]) await row(`${h}: ${t}`, async () => { const api = await ready(); await run(api, () => api.report[f]()); return run(api, () => api.report.show()); });
		await row(`${h}: a write to self.data.obj.x reaches the instance`, async () => { const api = await ready(); await run(api, () => api.jobs.node()); return `instance ${await api.data.obj.x}`; });
	}
} });
