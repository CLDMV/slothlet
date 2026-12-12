// A queue reading the job it holds after another module changed it; and an object a call returned outside every run.
import { repro } from "./_harness.mjs";
const S = `import { self } from "@cldmv/slothlet/runtime";\n`;
const files = {
	"api/queue/queue.mjs": S + `let list = []; export function add(j) { list.push(j); } export function next() { return list[0]; } export function all() { return list; } export function open() { return list.filter((j) => !j.done).length; }
export async function openAsked() { return (await self.queue.all()).filter((j) => !j.done).length; } export async function openEach() { return (await self.queue.next()).done ? 0 : 1; } export function finish(id) { list.find((j) => j.id === id).done = true; } export function mark(j) { j.done = true; } export function put(j) { list[0] = j; }\n`,
	"api/worker/worker.mjs": S + `export async function work() { (await self.queue.next()).done = true; } export async function byId() { await self.queue.finish((await self.queue.next()).id); } export async function hand() { await self.queue.mark(await self.queue.next()); } export async function putBack() { const j = await self.queue.next(); j.done = true; await self.queue.put(j); } export async function wrote() { const j = await self.queue.next(); j.tries = 1; await self.queue.finish(j.id); }\n`,
	"api/other/other.mjs": S + `export async function read() { return (await self.queue.next()).done; }\n`,
	"api/jobs/jobs.mjs": S + `const out = async (j) => { const asked = (await self.queue.next()).done; return { openCount: await self.queue.open(), openViaSelf: await self.queue.openAsked(), own: j.done, askedAgain: asked, other: await self.other.read() }; };
export async function go(how, seen) { const j = { id: 7, done: false }; await self.queue.add(j); if (seen) await self.other.read(); await self.worker[how](); return out(j); } export async function addOnly() { await self.queue.add({ id: 7, done: false }); }\n`,
	"api/session/session.mjs": S + `let s = null; export function set(v) { s = v; } export function current() { return s; } export function load() { return (s ??= { n: 1 }); } export function n() { return s.n; } export async function bump() { const k = await self.session.current(); k.n = 5; }\n`,
	"api/hold/hold.mjs": `let l = null; export function keep(v) { l = v; } export function get() { return l; } export function write(v) { v.n = 5; }\n`, "api/user/user.mjs": S + `export async function bump() { const k = await self.hold.get(); k.n = 5; }\n` };
const good = JSON.stringify({ openCount: 0, openViaSelf: 0, own: true, askedAgain: true, other: true });
const ways = { work: "worker sets done on what next() returned", byId: "worker calls queue.finish(id)", hand: "worker hands it back: queue.mark(job)", putBack: "worker sets done, queue.put(job) stores it again", wrote: "worker wrote something else first, then queue.finish(id)" }, expected = {};
for (const t of Object.values(ways)) { expected[t] = good; expected[`${t}, seen before`] = good; expected[`${t}; after the run the host asks queue.open()`] = "0"; }
expected["job added in run 1, worker in run 2, then queue.open()"] = "0";
for (const h of ["view", "api"]) { expected[`${h}: the app's own object, set() and read back outside, passed again in a run`] = "app reads 5"; expected[`${h}: an object a module made, loaded outside, passed again in a run`] = "instance 1"; expected[`${h}: the same, the receiver writes its argument`] = "instance 5"; }
await repro(import.meta.url, { files, expected, async probe({ load, full, row }) {
	const ready = async () => { const api = await load(); for (const n of ["queue", "worker", "other", "jobs", "session", "hold", "user"]) await api[n]; await api.queue.all(); await api.hold.get(); return api; };
	const V = (api, fn) => api.slothlet.context.run.self({}, fn);
	for (const [w, t] of Object.entries(ways)) { for (const seen of [false, true]) await row(seen ? `${t}, seen before` : t, async () => { const api = await ready(); return full(api, () => api.jobs.go(w, seen)); });
		await row(`${t}; after the run the host asks queue.open()`, async () => { const api = await ready(); await full(api, () => api.jobs.go(w, false)); return String(await api.queue.open()); }); }
	await row("job added in run 1, worker in run 2, then queue.open()", async () => { const api = await ready(); await full(api, () => api.jobs.addOnly()); await full(api, () => api.worker.work()); return String(await api.queue.open()); });
	for (const h of ["view", "api"]) { const on = (v, api) => (h === "view" ? v : api), go = (api, o, f) => V(api, async (v) => f(on(v, api), o));
		await row(`${h}: the app's own object, set() and read back outside, passed again in a run`, async () => { const api = await ready(), o = { n: 1 }; await api.session.set(o); await api.session.current(); await go(api, o, async (v) => { await v.hold.keep(o); await v.user.bump(); }); return `app reads ${o.n}`; });
		await row(`${h}: an object a module made, loaded outside, passed again in a run`, async () => { const api = await ready(), o = await api.session.load(); await go(api, o, async (v) => { await v.hold.keep(o); await v.user.bump(); }); return `instance ${await api.session.n()}`; });
		await row(`${h}: the same, the receiver writes its argument`, async () => { const api = await ready(), o = await api.session.load(); await go(api, o, (v) => v.hold.write(o)); return `instance ${await api.session.n()}`; }); }
} });
