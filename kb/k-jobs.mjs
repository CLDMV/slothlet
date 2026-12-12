// The jobs example by itself: what each version answers with no run, in a full and in a partial run.
import { repro } from "./_harness.mjs";
const S = `import { self } from "@cldmv/slothlet/runtime";\n`;
const files = { "api/queue/queue.mjs": `let list = []; export function add(j) { list.push(j); } export function next() { return list[list.length - 1]; } export function all() { return list; }\n`,
	"api/data/data.mjs": `export const obj = { x: 7 };\n`,
	"api/jobs/jobs.mjs": S + `export async function iso() { self.data.obj.x = 5; return self.data.obj.x; }
export async function done() { const job = { id: 7, done: false }; await self.queue.add(job); (await self.queue.next()).done = true; return job.done; }
export async function same() { const job = { id: 7 }; await self.queue.add(job); return (await self.queue.next()) === job; }
export async function includes() { const job = { id: 8 }; await self.queue.add(job); return (await self.queue.all()).includes(job); }\n` };
const expected = { "control, full run: a write to a node stays in the run": "instance 7", "control, partial run: the same": "instance 5" };
const calls = { done: "next().done = true, then job.done", same: "next() === job", includes: "all().includes(job)" };
for (const how of ["no run", "full run", "partial run", "run() with no options"]) for (const c of Object.values(calls)) expected[`${how}: ${c}`] = "true";
await repro(import.meta.url, { files, expected, async probe({ load, row }) {
	const ready = async () => { const api = await load(); await api.queue; await api.jobs; await api.data; await api.data.obj; await api.queue.all(); return api; };
	const ways = { "no run": (api, f) => f(), "full run": (api, f) => api.slothlet.context.scope({ context: {}, isolation: "full", fn: f }), "partial run": (api, f) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn: f }), "run() with no options": (api, f) => api.slothlet.context.run({}, f) };
	for (const [name, way] of [["control, full run: a write to a node stays in the run", "full run"], ["control, partial run: the same", "partial run"]]) { const api = await ready(); await row(name, async () => { await ways[way](api, () => api.jobs.iso()); return `instance ${await api.data.obj.x}`; }); }
	for (const how of Object.keys(ways)) for (const [f, label] of Object.entries(calls)) { const api = await ready(); await row(`${how}: ${label}`, async () => String(await ways[how](api, () => api.jobs[f]()))); }
} });
