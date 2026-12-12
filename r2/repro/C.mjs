// C: a full run already open sees some members the host defines on the instance afterwards.
// 3.24.0 documents full isolation as reading through to the live api, so it promises no start snapshot (its control shows that).
import { repro, NA } from "./_harness.mjs";
const K = Symbol.for("rv.c");
const files = { "extra/extra.mjs": "export const hi = () => 1;\n", "api/data/data.mjs": "export const count = 1; export const obj = { x: 7, deep: { x: 1 } }; export const made = Object.assign(Object.create({ inherited: 1 }), { x: 7, deep: { x: 1 } });\n",
	"api/user/user.mjs": `import { self } from "@cldmv/slothlet/runtime"; const at = { root: () => self, data: () => self.data, obj: () => self.data.obj, objDeep: () => self.data.obj.deep, made: () => self.data.made, madeDeep: () => self.data.made.deep };
export function look(where, key) { const o = at[where](), k = key === "sym" ? Symbol.for("rv.c") : key; return "read " + String(o[k]) + ", in " + (k in o); } export function write() { self.data.obj.x = 5; return self.data.obj.x; }\n` };
const G = { get: () => 9, enumerable: true, configurable: true }, V = { value: 9, writable: true, enumerable: true, configurable: true }; const none = "read undefined, in false; instance 9";
const ROWS = [["getter", "data", "late", G], ["getter", "obj", "late", G], ["value", "data", "late", V], ["value", "obj", "late", V], ["value", "objDeep", "late", V], ["getter", "objDeep", "late", G], ["value", "made", "late", V], ["value", "madeDeep", "late", V], ["value", "root", "sym", V], ["getter", "root", "sym", G]];
const expected = { "control: run is isolated (its write stays in it)": "run 5, instance 7", "control: an assignment after the start is not seen": "read 7, in true; instance 8", "control: a run opened after the getter sees it": "read 9, in true" };
for (const [kind, where, key] of ROWS) expected[`${kind} defined at ${where}.${key} after the start`] = none; for (const [kind, where, key] of ROWS.slice(0, 8)) expected[`${kind} at ${where}.${key}, run then gets its own tree`] = none;
await repro(import.meta.url, { files, expected, async probe({ load, full, row, own }) {
	const at = (r, w) => ({ root: () => r, data: () => r.data, obj: () => r.data.obj, objDeep: () => r.data.obj.deep, made: () => r.data.made, madeDeep: () => r.data.made.deep })[w]();
	const warm = async (api) => { await api.data; await api.data.obj; await api.data.obj.deep; await api.data.made; await api.data.made.deep; await api.user; return api; };
	const go = async (where, key, change, tree) => { const api = await warm(await load()); const gate = Promise.withResolvers(); const p = full(api, async () => { await gate.promise; if (tree) { if (!(await own(api))) return NA; await warm(api); } return api.user.look(where, key); }); const k = key === "sym" ? K : key; change(at(api, where), k); gate.resolve(); const r = await p; return r === NA ? NA : `${r}; instance ${at(api, where)[k]}`; };
	await row("control: run is isolated (its write stays in it)", async () => { const api = await warm(await load()); return `run ${await full(api, () => api.user.write())}, instance ${api.data.obj.x}`; });
	await row("control: an assignment after the start is not seen", () => go("obj", "x", (o) => { o.x = 8; }));
	await row("control: a run opened after the getter sees it", async () => { const api = await warm(await load()); Object.defineProperty(api.data, "late", G); return full(api, () => api.user.look("data", "late")); });
	for (const [kind, where, key, d] of ROWS) await row(`${kind} defined at ${where}.${key} after the start`, () => go(where, key, (o, k) => Object.defineProperty(o, k, d)));
	for (const [kind, where, key, d] of ROWS.slice(0, 8)) await row(`${kind} at ${where}.${key}, run then gets its own tree`, () => go(where, key, (o, k) => Object.defineProperty(o, k, d), true));
} });
