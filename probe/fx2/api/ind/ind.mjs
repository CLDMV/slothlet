import { self } from "@cldmv/slothlet/runtime";
let held, heldAcc, heldFn;
export const acc = {
	plainAcc: { n: 1, get gn() { return this.n; }, set sn(v) { this.n = v; } },
	get g() { held.x = 50; return held.x; }, set s(v) { held.x = v; }, m() { held.x = 51; return held.x; }, get r() { return held.x; },
	get gs() { self.data.obj.x = 60; return self.data.obj.x; }, get nested() { return heldAcc.r; }
};
export function callLeaf() { held.x = 53; return held.x; }
export function capture() { held = self.data.obj; heldAcc = self.ind.acc; heldFn = self.ind; return true; }
export function go(how) {
	switch (how) {
		case "heldGet": return heldAcc.g;
		case "selfGet": return self.ind.acc.g;
		case "heldSet": heldAcc.s = 52; return held.x;
		case "selfSet": self.ind.acc.s = 52; return held.x;
		case "heldCall": return heldAcc.m();
		case "selfCall": return self.ind.acc.m();
		case "heldLeaf": return heldFn.callLeaf();
		case "heldGetSelfWrite": return heldAcc.gs;
		case "direct": held.x = 54; return held.x;
		case "readThroughGetter": self.data.obj.x = 55; return heldAcc.r;
		case "readNested": self.data.obj.x = 56; return heldAcc.nested;
		case "heldHas": self.data.obj.z = 1; return "z" in held;
		case "heldKeys": self.data.obj.z = 1; return Object.keys(held).join();
		case "heldDesc": self.data.obj.x = 57; return Object.getOwnPropertyDescriptor(held, "x").value;
		case "heldSpread": self.data.obj.x = 58; return JSON.stringify({ ...held });
		case "heldJson": self.data.obj.x = 58; return JSON.stringify(held);
		case "heldFreeze": Object.freeze(held); return Object.isFrozen(held) + "," + Object.isFrozen(self.data.obj);
		case "heldProto": Object.setPrototypeOf(held, { pz: 9 }); return held.pz + "," + self.data.obj.pz + "," + (Object.getPrototypeOf(held)?.pz);
		case "heldAssign": Object.assign(held, { x: 59, y: 1 }); return held.x + "," + held.y;
		case "heldSort": held.arr = [3, 1]; held.arr.sort(); return held.arr.join();
	}
}
export async function goAsync(how) { await null; return go(how); }
export function viaTimer(how) { return new Promise((r) => setTimeout(() => r(go(how)), 1)); }

let heldAcc2;
export function go2(how) {
	heldAcc2 = heldAcc;
	const tr = (f) => { try { return String(f()); } catch (e) { return "E:" + e.name; } };
	switch (how) {
		case "heldFreeze": return [tr(() => (Object.freeze(held), "ok")), tr(() => held.x), tr(() => self.data.obj.x), Object.isFrozen(held), Object.isFrozen(self.data.obj)].join();
		case "heldSeal": return [tr(() => (Object.seal(held), "ok")), tr(() => held.x), tr(() => self.data.obj.x), Object.isSealed(held), Object.isSealed(self.data.obj)].join();
		case "heldPrevent": return [tr(() => (Object.preventExtensions(held), "ok")), Object.isExtensible(held), Object.isExtensible(self.data.obj)].join();
		case "heldDefine": return [tr(() => (Object.defineProperty(held, "fix", { value: 5 }), "ok")), tr(() => held.fix), tr(() => self.data.obj.fix)].join();
		case "heldDelete": return [tr(() => delete held.x), tr(() => held.x), "x" in held, tr(() => self.data.obj.x)].join();
		case "heldProto": { const p = { pz: 9 }; return [tr(() => (Object.setPrototypeOf(held, p), "ok")), held.pz, Object.getPrototypeOf(held)?.pz, "pz" in held, Object.getPrototypeOf(self.data.obj)?.pz].join(); }
		case "heirGet": { const h = Object.create(heldAcc2.plainAcc); Object.defineProperty(h, "n", { value: 71, writable: true, configurable: true, enumerable: true }); return tr(() => h.gn); }
		case "heirSelfGet": { const h = Object.create(self.ind.acc.plainAcc); Object.defineProperty(h, "n", { value: 71, writable: true, configurable: true, enumerable: true }); return tr(() => h.gn); }
		case "superGet": { const h = { __proto__: heldAcc2.plainAcc, n: 71, get gn() { return super.gn; } }; return tr(() => h.gn); }
		case "heirSet": { const h = Object.create(heldAcc2.plainAcc); h.sn = 72; return [Object.hasOwn(h, "n"), h.n, heldAcc2.plainAcc.n].join(); }
		case "heirData": { const h = Object.create(held); self.data.obj.x = 80; return [h.x, held.x].join(); }
	}
}
