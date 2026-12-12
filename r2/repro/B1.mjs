// B1: in a full run with no tree of its own, a denied assignment through the run's own `self` runs the module's setter.
import { repro, NA } from "./_harness.mjs"; import { files, DENY, warm, tryIt, DENIED, DONE, isolated } from "./_perm.mjs";
const expected = { "control: no rule, full run, self": DONE, "control: deny, instance, self": DENIED, "control: deny, full run, data member": DENIED, "control: full run is isolated": "run 5, instance 7", "deny, full run, self": DENIED, "deny, full run with its own tree, self": DENIED };
await repro(import.meta.url, { files, expected, async probe({ load, full, row, own }) {
	const free = await load([]); await warm(free); await row("control: no rule, full run, self", () => full(free, () => tryIt(free, "assign")));
	const api = await load(DENY); await warm(api); await row("control: deny, instance, self", () => tryIt(api, "assign")); await row("control: deny, full run, data member", () => full(api, () => tryIt(api, "plainData"))); await row("control: full run is isolated", () => isolated(full, api));
	await row("deny, full run, self", () => full(api, () => tryIt(api, "assign")));
	await row("deny, full run with its own tree, self", () => full(api, async () => { if (!(await own(api))) return NA; await warm(api); return tryIt(api, "assign"); }));
} });
