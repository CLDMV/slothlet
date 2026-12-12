// D2: in a run, a module hands its private object to a callback, which writes to it. And: the host passes its own object, one module keeps it, another changes it.
import { repro } from "./_harness.mjs";
const files = { "extra/extra.mjs": "export const hi = () => 1;\n",
	"api/data/data.mjs": `const priv = { n: 1 }; let kept = null; export const obj = { x: 7 };
export function getPriv() { return priv; } export function privN() { return priv.n; } export function each(cb) { return cb(priv); } export async function eachLater(cb) { await null; return cb(priv); }
export function keep(v) { kept = v; } export function getKept() { return kept; }\n`,
	"api/user/user.mjs": `import { self } from "@cldmv/slothlet/runtime";
export function writeObj() { self.data.obj.x = 5; return self.data.obj.x; } export function setReturned() { return Promise.resolve(self.data.getPriv()).then((p) => { p.n = 5; return p.n; }); }
export function viaCb() { return self.data.each((p) => { p.n = 5; return p.n; }); } export function forward(v) { return self.data.keep(v); }
export async function change() { const k = await self.data.getKept(); k.n = 5; return k.n; }\n` };
const expected = { "control: full run is isolated (node member)": "run 5, instance 7", "control: module writes the returned object": "run 5, instance 1", "host callback, through api": "run 5, instance 5", "host callback, through the run's view": "run 5, instance 1", "host callback after an await, through the run's view": "run 5, instance 1", "module callback, through self": "run 5, instance 1",
	"host object kept through api, changed by another module": "run 5, host reads 5", "host object kept through the run's view, changed by another module": "run 5, host reads 5", "host object forwarded by a module, changed by that module": "run 5, host reads 5", "no run: host object kept, changed by another module": "run 5, host reads 5" };
// Through `api` the host chose not to be isolated (CONTEXT-PROPAGATION.md), so 5 is the documented answer there.
await repro(import.meta.url, { files, expected, async probe({ load, full, row, v3 }) {
	const ready = async () => { const api = await load(); await api.data; await api.data.obj; await api.user; return api; };
	const view = async (api, fn) => v3 ? "n/a" : api.slothlet.context.run.self({}, fn);
	const set = (p) => { p.n = 5; return p.n; };
	const inst = async (name, f) => { const api = await ready(); await row(name, async () => { const r = await f(api); return r === "n/a" ? r : `run ${r}, instance ${await api.data.privN()}`; }); };
	const host = async (name, f) => { const api = await ready(); await row(name, async () => { const o = { n: 1 }; const r = await f(api, o); return r === "n/a" ? r : `run ${r}, host reads ${o.n}`; }); };
	const c = await ready(); await row("control: full run is isolated (node member)", async () => `run ${await full(c, () => c.user.writeObj())}, instance ${await c.data.obj.x}`);
	await inst("control: module writes the returned object", (api) => full(api, () => api.user.setReturned()));
	await inst("host callback, through api", (api) => full(api, () => api.data.each(set)));
	await inst("host callback, through the run's view", (api) => view(api, (v) => v.data.each(set)));
	await inst("host callback after an await, through the run's view", (api) => view(api, (v) => v.data.eachLater(set)));
	await inst("module callback, through self", (api) => full(api, () => api.user.viaCb()));
	await host("no run: host object kept, changed by another module", async (api, o) => { await api.data.keep(o); return api.user.change(); });
	await host("host object kept through api, changed by another module", (api, o) => full(api, async () => { await api.data.keep(o); return api.user.change(); }));
	await host("host object kept through the run's view, changed by another module", (api, o) => view(api, async (v) => { await v.data.keep(o); return v.user.change(); }));
	await host("host object forwarded by a module, changed by that module", (api, o) => full(api, async () => { await api.user.forward(o); return api.user.change(); }));
} });
