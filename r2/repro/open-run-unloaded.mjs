// An open full-isolation run must read a folder as it was when the run started. When the folder has not loaded yet, the
// run reads a change made after it started.
// Run: node open-run-unloaded.mjs next=<tree> base=<tree> v324=<folder with node_modules/@cldmv/slothlet>
import { repro, NA } from "./_harness.mjs";
const files = {
	"api/deep/alpha.mjs": "export function alpha() { return 1; }\n",
	"api/deep/beta.mjs": "export function beta() { return 1; }\n",
	"api/reader.mjs": `import { self } from "@cldmv/slothlet/runtime";
const kind = (v) => (v === null || (typeof v !== "object" && typeof v !== "function") ? String(v) : "node");
export function warm() { return true; }
export function write() { self.deep.m = 1; return true; }
export async function look() { await self.deep.beta(); for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); return "m=" + kind(self.deep.m) + " alpha=" + kind(self.deep.alpha); }
`,
	"extra/hello.mjs": "export function hello() { return 1; }\n"
};
const CLEAN = "m=undefined alpha=node";
const set = (api) => { api.deep.m = 1; };
const define = (api) => { Object.defineProperty(api.deep, "m", { value: 1, writable: true, enumerable: true, configurable: true }); };
const replace = (api) => { delete api.deep.alpha; api.deep.alpha = 7; };
const gate = () => { let go; const p = new Promise((r) => { go = r; }); return { p, go }; };
const expected = {
	"control: no change at all": CLEAN,
	"control: set before the run starts": "m=1 alpha=node",
	"control: folder loaded before the run, set after it started": CLEAN,
	"unloaded, set after the run started": CLEAN,
	"unloaded, define after the run started": CLEAN,
	"unloaded, delete then set after the run started": CLEAN,
	"unloaded, set after the run started, run then gets its own tree": CLEAN,
	"unloaded, outer run sets after the nested run started": CLEAN
};
await repro(import.meta.url, { files, expected, async probe({ load, full, row, own }) {
	const fresh = async () => { const api = await load(); await api.reader.warm(); return api; };
	const later = async (change, { loaded = false, tree = false } = {}) => {
		const api = await fresh(); if (loaded) await api.deep.beta();
		const started = gate(), changed = gate();
		const run = full(api, async () => { started.go(); await changed.p; if (tree && !(await own(api))) return NA; return api.reader.look(); });
		await started.p; change(api); changed.go(); return run;
	};
	await row("control: no change at all", () => later(() => {}));
	await row("control: set before the run starts", async () => { const api = await fresh(); await api.deep.beta(); set(api); return full(api, () => api.reader.look()); });
	await row("control: folder loaded before the run, set after it started", () => later(set, { loaded: true }));
	await row("unloaded, set after the run started", () => later(set));
	await row("unloaded, define after the run started", () => later(define));
	await row("unloaded, delete then set after the run started", () => later(replace));
	await row("unloaded, set after the run started, run then gets its own tree", () => later(set, { tree: true }));
	await row("unloaded, outer run sets after the nested run started", async () => { const api = await fresh(); return full(api, async () => {
		if (!(await own(api))) return NA; await api.reader.warm();
		const started = gate(), changed = gate(); const nested = full(api, async () => { started.go(); await changed.p; return api.reader.look(); });
		await started.p; await api.reader.write(); changed.go(); return nested; }); });
} });
