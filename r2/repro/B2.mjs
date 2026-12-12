// B2: a getter or setter reached through a captured node, writing through a captured node, changes the instance from inside a full run.
import { repro } from "./_harness.mjs"; import { files, inRun } from "./_cap.mjs";
const OK = "run 50, instance 7"; const expected = { "control: self write": "run 5, instance 7", "captured node, direct write": "run 5, instance 7", "getter reached through self": OK, "setter reached through self": OK, "getter reached through the captured node": OK, "setter reached through the captured node": OK, "getter, nested full run": OK, "getter, after an await": OK };
await repro(import.meta.url, { files, expected, async probe({ load, full, row }) {
	for (const [n, h] of [["control: self write", "selfWrite"], ["captured node, direct write", "heldWrite"], ["getter reached through self", "selfGetter"], ["setter reached through self", "selfSetter"], ["getter reached through the captured node", "getter"], ["setter reached through the captured node", "setter"]]) await row(n, () => inRun(load, full, h));
	await row("getter, nested full run", () => inRun(load, full, "getter", (f, api) => full(api, f))); await row("getter, after an await", () => inRun(load, full, "getter", async (f) => { await new Promise((r) => setTimeout(r, 1)); return f(); }));
} });
