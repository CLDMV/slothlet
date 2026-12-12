// A2: in a full run with no tree of its own, a denied assignment through a node captured before the run runs the module's setter.
import { repro, NA } from "./_harness.mjs"; import { files, DENY, warm, tryIt, DENIED, DONE, isolated } from "./_perm.mjs";
const expected = { "control: no rule, full run, captured node": DONE, "control: deny, instance, captured node": DENIED, "control: full run is isolated": "run 5, instance 7", "deny, full run, captured node": DENIED, "deny, nested full run, captured node": DENIED, "deny, full run with its own tree, captured node": DENIED };
await repro(import.meta.url, { files, expected, async probe({ load, full, row, own }) {
	const free = await load([]); await warm(free); await row("control: no rule, full run, captured node", () => full(free, () => tryIt(free, "heldAssign")));
	const api = await load(DENY); await warm(api); await row("control: deny, instance, captured node", () => tryIt(api, "heldAssign")); await row("control: full run is isolated", () => isolated(full, api));
	await row("deny, full run, captured node", () => full(api, () => tryIt(api, "heldAssign"))); await row("deny, nested full run, captured node", () => full(api, () => full(api, () => tryIt(api, "heldAssign"))));
	await row("deny, full run with its own tree, captured node", () => full(api, async () => { if (!(await own(api))) return NA; await api.data; return tryIt(api, "heldAssign"); }));
} });
