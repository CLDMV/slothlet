// A1: a write deny does not stop a module's setter when the write is made on an object inheriting from the node.
import { repro, NA } from "./_harness.mjs"; import { files, DENY, warm, tryIt, DENIED, DONE, isolated } from "./_perm.mjs";
const H = ["heir", "reflect", "super"]; const expected = { "control: no rule, instance, heir": DONE, "control: deny, instance, plain assignment": DENIED, "control: full run is isolated": "run 5, instance 7" };
for (const w of ["instance", "full run", "full run with its own tree"]) for (const h of H) expected[`deny, ${w}, ${h}`] = DENIED;
await repro(import.meta.url, { files, expected, async probe({ load, full, row, own }) {
	const free = await load([]); await warm(free); await row("control: no rule, instance, heir", () => tryIt(free, "heir"));
	const api = await load(DENY); await warm(api); await row("control: deny, instance, plain assignment", () => tryIt(api, "assign")); await row("control: full run is isolated", () => isolated(full, api));
	for (const h of H) { await row(`deny, instance, ${h}`, () => tryIt(api, h)); await row(`deny, full run, ${h}`, () => full(api, () => tryIt(api, h)));
		await row(`deny, full run with its own tree, ${h}`, () => full(api, async () => { if (!(await own(api))) return NA; await warm(api); return tryIt(api, h); })); }
} });
