// A3b: the host reads a module's private object through `api` in a run and passes it to a leaf; the run's `self` write to it then reaches the instance.
import { repro } from "./_harness.mjs"; import { files, warm, isolated } from "./_hand.mjs";
const expected = { "control: full run is isolated (node member)": "run 5, instance 7", "control: host reads it, passes nothing": "run 5, instance 1", "host passes it to a leaf, then self writes": "run 5, instance 1" };
await repro(import.meta.url, { files, expected, async probe({ load, full, row }) {
	const go = async (pass) => { const api = await load(); await warm(api); const r = await full(api, async () => { const raw = await api.data.getPriv(); if (pass) await api.user.echo(raw); return api.user.setPriv(5); }); return `run ${r}, instance ${await api.data.privN()}`; };
	const c = await load(); await warm(c); await row("control: full run is isolated (node member)", () => isolated(full, c)); await row("control: host reads it, passes nothing", () => go(false)); await row("host passes it to a leaf, then self writes", () => go(true));
} });
