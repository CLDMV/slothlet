// B3: after a run writes z through self, a captured node reads z as the run does but in / keys / descriptor / JSON answer the instance.
import { repro } from "./_harness.mjs"; import { files, setup } from "./_cap.mjs";
const ALL = "read 1; in true; keys x,z; descriptor 1; json {\"x\":7,\"z\":1}; instance has z "; const expected = { "control: same questions through self": ALL + "false", "control: captured node, no run": ALL + "true", "captured node in a full run": ALL + "false" };
await repro(import.meta.url, { files, expected, async probe({ load, full, row }) {
	const go = async (how, run) => { const api = await setup(load); const f = () => api.user.go(how); const r = await (run ? full(api, f) : f()); return `${r}; instance has z ${"z" in api.data.obj}`; };
	await row("control: same questions through self", () => go("viewsSelf", true)); await row("control: captured node, no run", () => go("views", false)); await row("captured node in a full run", () => go("views", true));
} });
