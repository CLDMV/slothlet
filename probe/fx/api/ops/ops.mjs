import { self } from "@cldmv/slothlet/runtime";
import { act as actOn, dump as dumpOf, pick, TARGETS } from "../../lib/ops.mjs";
const held = {};
export function capture(slot) { held[slot] = {}; for (const t of TARGETS) held[slot][t] = pick(self, t); return true; }
export function act(slot, target, op, heir) {
	let t;
	try { t = slot === "self" ? pick(self, target) : slot === "giveRaw" ? self.data.giveRaw() : slot === "giveSelf" ? self.data.giveSelf() : held[slot][target]; } catch (e) { return `P:${e?.code ?? e?.name}`; }
	return actOn(t, op, heir);
}
export function dump(target) { return dumpOf(pick(self, target)); }
export function define(target, key, kind) { Object.defineProperty(pick(self, target), key, { value: { value: 9, writable: true, enumerable: true, configurable: true }, getter: { get: () => 9, enumerable: true, configurable: true }, hiddenGetter: { get: () => 9, enumerable: false, configurable: true }, setterOnly: { set() {}, enumerable: true, configurable: true } }[kind]); }
