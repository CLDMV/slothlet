// The fixture and rule A1, A2 and B1 share: `data` exports a setter that changes the module's own state, `user` may not write under data.
export const files = {
	"extra/extra.mjs": "export const hi = () => 1;\n",
	"api/data/data.mjs": `import { self } from "@cldmv/slothlet/runtime";
let state = "untouched"; export const gate = { set cs(v) { state = v; }, plain: "p" }; export const obj = { x: 7 };
export function reset() { state = "untouched"; } export function state_() { return state; } export function writeObj() { self.data.obj.x = 5; return self.data.obj.x; }\n`,
	"api/user/user.mjs": `import { self } from "@cldmv/slothlet/runtime";
let held; export function capture() { held = self.data.gate; return 1; }
export function go(how) { const g = how.startsWith("held") ? held : self.data.gate;
	switch (how) { case "plainData": g.plain = "changed"; break; case "assign": case "heldAssign": g.cs = "CHANGED"; break;
		case "heir": case "heldHeir": Object.create(g).cs = "CHANGED"; break; case "reflect": Reflect.set(g, "cs", "CHANGED", {}); break;
		case "super": ({ __proto__: g, f() { super.cs = "CHANGED"; } }).f(); break; } return "accepted"; }\n`
};
export const DENY = [{ caller: "user.**", target: "data.**:write", effect: "deny" }];
import { attempt } from "./_harness.mjs";
export const warm = async (api) => { await api.data; await api.data.gate; await api.data.obj; await api.user; await api.user.capture(); };
export const tryIt = async (api, how) => { await api.data.reset(); const r = await attempt(() => api.user.go(how)); return `${r}; module state ${await api.data.state_()}`; };
export const DENIED = "throws PERMISSION_DENIED; module state untouched", DONE = "accepted; module state CHANGED";
export const isolated = async (full, api) => { const inRun = await full(api, () => api.data.writeObj()); return `run ${inRun}, instance ${await api.data.obj.x}`; };
