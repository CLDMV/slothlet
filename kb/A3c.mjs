// A3c: an object the outer run passed to a leaf that keeps it: a nested run's write to it reaches the outer run.
import { repro, NA } from "./_harness.mjs"; import { files, warm } from "./_hand.mjs";
const expected = { "control: nested run is isolated (node member)": "nested 5, outer 7", "nested run writes the kept object": "nested 5, outer 0", "outer run with its own tree": "nested 5, outer 0", "nested run with its own tree": "nested 5, outer 0" };
await repro(import.meta.url, { files, expected, async probe({ load, full, row, own }) {
	await row("control: nested run is isolated (node member)", async () => { const api = await load(); await warm(api); return full(api, async () => { const n = await full(api, () => api.user.writeObj()); return `nested ${n}, outer ${await api.data.obj.x}`; }); });
	const go = async (outerTree, nestedTree) => { const api = await load(); await warm(api); return full(api, async () => { if (outerTree) { if (!(await own(api))) return NA; await warm(api); } const x = { n: 0 }; await api.user.keep(x); const n = await full(api, async () => { if (nestedTree) { if (!(await own(api))) return NA; await warm(api); } return api.user.setKept(5); }); return n === NA ? NA : `nested ${n}, outer ${x.n}`; }); };
	await row("nested run writes the kept object", () => go()); await row("outer run with its own tree", () => go(true)); await row("nested run with its own tree", () => go(false, true));
} });
