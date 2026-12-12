import { self } from "@cldmv/slothlet/runtime";
const S = Symbol.for("rv.own");
const t = (f) => { try { const r = f(); return "OK:" + (typeof r === "object" ? "{}" : String(r)); } catch (e) { return e.code ?? e.name; } };
let held = {};
export function capture() { held.gate = self.data.gate; held.data = self.data; held.obj = self.data.obj; return true; }
export function steal() {
	return JSON.stringify({
		made: t(() => (self.made = 9)), madeX: t(() => (self.made.x = 9)), prim: t(() => (self.prim = 9)), hid: t(() => (self.hid = 9)), hidX: t(() => (self.hid.x = 9)),
		sym: t(() => (self[S] = 9)), subX: t(() => (self.ownm.sub.x = 9)), sub: t(() => (self.ownm.sub = 9)), ownSym: t(() => (self.ownm[S] = 9)), acc: t(() => (self.acc = 9)),
		delMade: t(() => delete self.made), delHid: t(() => delete self.hid), defAcc: t(() => Object.defineProperty(self, "acc", { value: 1, configurable: true }) && 1)
	});
}
export function tryGate(how, from) {
	const g = from === "held" ? held.gate : self.data.gate;
	return t(() => {
		switch (how) {
			case "set": g.cs = "STOLEN"; return 1;
			case "data": g.plain = "STOLEN"; return g.plain;
			case "defData": Object.defineProperty(g, "plain", { value: "STOLEN", configurable: true, writable: true, enumerable: true }); return g.plain;
			case "del": return delete g.plain;
			case "heirSet": Object.create(g).cs = "STOLEN"; return 1;
			case "reflectSet": return Reflect.set(g, "cs", "STOLEN", {});
			case "heir2Set": Object.create(Object.create(g)).cs = "STOLEN"; return 1;
			case "get": return g.cg;
			case "heirGet": return Object.create(g).cg;
			case "reflectGet": return Reflect.get(g, "cg", {});
			case "plain": return g.plain;
			case "heirPlain": return Object.create(g).plain;
			case "heirCall": return Object.create(g).m();
			case "super": return { __proto__: g, f() { super.cs = "STOLEN"; return 1; } }.f();
			case "superGet": return { __proto__: g, f() { return super.cg; } }.f();
			case "class": { const h = Object.create(g); h.cs = "STOLEN"; return Object.getOwnPropertyNames(h).join(); }
		}
	});
}
export function hid(from) { const d = from === "held" ? held.data : self.data; return [t(() => d._hid), t(() => Object.create(d)._hid), t(() => Reflect.get(d, "_hid", {})), t(() => "_hid" in Object.create(d))].join(); }
