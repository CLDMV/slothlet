// A4: (a) freezing a captured node in a full run throws and loses a member; (b) a setter reached through a captured node writes where the next read does not look.
import { repro } from "./_harness.mjs"; import { files, setup, inRun } from "./_cap.mjs";
const expected = { "control: self write in a full run": "run 5, instance 7", "control: freeze through self in a full run": "frozen, self x 7; instance frozen false", "a) freeze through the captured node": "frozen, held.x 7, self x 7; instance frozen false", "control: setter then read, no run": "50", "b) setter then read through captured nodes": "50" };
await repro(import.meta.url, { files, expected, async probe({ load, full, row }) {
	const fr = async (how) => { const api = await setup(load); const r = await full(api, () => api.user.go(how)); return `${r}; instance frozen ${Object.isFrozen(api.data.obj)}`; };
	await row("control: self write in a full run", () => inRun(load, full, "selfWrite")); await row("control: freeze through self in a full run", () => fr("freezeSelf")); await row("a) freeze through the captured node", () => fr("freeze"));
	await row("control: setter then read, no run", async () => (await setup(load)).user.go("setterThenHeld")); await row("b) setter then read through captured nodes", async () => { const api = await setup(load); return full(api, () => api.user.go("setterThenHeld")); });
} });
