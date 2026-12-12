// A5: in a run with its own tree, an object reached inside an argument and kept by the leaf no longer comes back as itself.
import { repro, NA } from "./_harness.mjs"; import { files, warm } from "./_hand.mjs";
const expected = { "control: instance, kept inner object === given": "true", "control: own tree, echo(x) === x": "true", "run without its own tree, kept inner object === given": "true", "own tree, kept inner object === given": "true" };
await repro(import.meta.url, { files, expected, async probe({ load, full, row, own }) {
	const api = await load(); await warm(api); const g = () => api.user.keepInSame({ i: { m: 0 } });
	await row("control: instance, kept inner object === given", g); await row("run without its own tree, kept inner object === given", () => full(api, g));
	await row("control: own tree, echo(x) === x", () => full(api, async () => { if (!(await own(api))) return NA; await warm(api); return api.user.echo({}); }));
	await row("own tree, kept inner object === given", () => full(api, async () => { if (!(await own(api))) return NA; await warm(api); return g(); }));
} });
