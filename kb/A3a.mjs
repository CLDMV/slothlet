// A3a: module code passes its private object to a leaf inside a run; the run's later write to that object reaches the instance.
import { repro, NA } from "./_harness.mjs"; import { files, warm, isolated } from "./_hand.mjs";
const expected = { "control: full run is isolated (node member)": "run 5, instance 7", "control: private object, nothing passed": "run 5, instance 1", "object passed by its module, then written": "run 5, instance 1", "own tree, control: nothing passed": "run 5, instance 1", "own tree, object passed, then written": "run 5, instance 1" };
await repro(import.meta.url, { files, expected, async probe({ load, full, row, own }) {
	const go = async (f, tree) => { const api = await load(); await warm(api); const r = await full(api, async () => { if (tree) { if (!(await own(api))) return NA; await warm(api); } return api.user[f](5); }); return r === NA ? NA : `run ${r}, instance ${await api.data.privN()}`; };
	const c = await load(); await warm(c); await row("control: full run is isolated (node member)", () => isolated(full, c));
	await row("control: private object, nothing passed", () => go("setPriv")); await row("object passed by its module, then written", () => go("touchThenSet"));
	await row("own tree, control: nothing passed", () => go("setPriv", true)); await row("own tree, object passed, then written", () => go("touchThenSet", true));
} });
