// The fixture A4, B2 and B3 share: `user` captures `self.data.obj` and `self.user.acc` before any run.
export const files = { "api/data/data.mjs": "export const obj = { x: 7 };\n", "api/user/user.mjs": `import { self } from "@cldmv/slothlet/runtime";
let held, heldAcc; export const acc = { get g() { held.x = 50; return "ran"; }, set s(v) { held.x = v; } };
export function capture() { held = self.data.obj; heldAcc = self.user.acc; return 1; }
const t = (f) => { try { return String(f()); } catch (e) { return "throws " + (e.code ?? e.name); } };
export function go(how) { switch (how) {
	case "selfWrite": self.data.obj.x = 5; return self.data.obj.x; case "heldWrite": held.x = 5; return self.data.obj.x;
	case "getter": t(() => heldAcc.g); return self.data.obj.x; case "setter": heldAcc.s = 50; return self.data.obj.x;
	case "selfGetter": t(() => self.user.acc.g); return self.data.obj.x; case "selfSetter": self.user.acc.s = 50; return self.data.obj.x;
	case "setterThenHeld": heldAcc.s = 50; return held.x;
	case "freeze": return [t(() => (Object.freeze(held), "frozen")), "held.x " + t(() => held.x), "self x " + t(() => self.data.obj.x)].join(", ");
	case "freezeSelf": return [t(() => (Object.freeze(self.data.obj), "frozen")), "self x " + t(() => self.data.obj.x)].join(", ");
	case "views": self.data.obj.z = 1; return ["read " + held.z, "in " + ("z" in held), "keys " + Object.keys(held), "descriptor " + Object.getOwnPropertyDescriptor(held, "z")?.value, "json " + JSON.stringify(held)].join("; ");
	case "viewsSelf": { const o = self.data.obj; o.z = 1; return ["read " + o.z, "in " + ("z" in o), "keys " + Object.keys(o), "descriptor " + Object.getOwnPropertyDescriptor(o, "z")?.value, "json " + JSON.stringify(o)].join("; "); }
} }\n` };
export const setup = async (load) => { const api = await load(); await api.data; await api.data.obj; await api.user; await api.user.acc; await api.user.capture(); return api; };
export const inRun = async (load, full, how, wrap = (f) => f()) => { const api = await setup(load); const r = await full(api, () => wrap(() => api.user.go(how), api)); return `run ${r}, instance ${await api.data.obj.x}`; };
