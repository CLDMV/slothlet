import { self } from "@cldmv/slothlet/runtime";
const S = Symbol.for("rv.own");
export function make() {
	self.made = { x: 1 }; self.prim = 1;
	Object.defineProperty(self, "hid", { value: { x: 1 }, enumerable: false, writable: true, configurable: true });
	self[S] = { x: 1 }; self.ownm.sub = { x: 1 }; self.ownm[S] = { x: 1 };
	try { Object.defineProperty(self, "acc", { get() { return "g"; }, set() {}, enumerable: true, configurable: true }); } catch (e) { return "acc:" + e.code; }
	return "ok";
}
export function rewrite() { self.made.x = 2; self.prim = 2; self.ownm.sub.x = 2; return "ok"; }
