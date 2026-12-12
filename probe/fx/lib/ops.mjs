import { SYM } from "./model.mjs";
export const NEW = Symbol.for("rv.new");
const full = { writable: true, enumerable: true, configurable: true };
const show = (v) => (v === null ? "null" : typeof v === "object" ? "{}" : typeof v === "function" ? "fn" : typeof v === "symbol" ? "sym" : String(v));
export const OPS = {
	rx: (t) => t.x, rgx: (t) => t.gx, rpx: (t) => t.px, rpgx: (t) => t.pgx, rsym: (t) => t[SYM], rnew: (t) => t.a,
	racc: (t) => t.acc, rsacc: (t) => t[NEW],
	wx: (t) => { t.x = 11; return t.x; },
	wnew: (t) => { t.a = 1; return t.a; },
	wpx: (t) => { t.px = 12; return t.px; },
	wsx: (t) => { t.sx = 13; return t.x; },
	wpsx: (t) => { t.psx = 14; return t.x; },
	wsym: (t) => { t[SYM] = "w"; return t[SYM]; },
	wacc: (t) => { t.acc = 15; return t.x; },
	wro: (t) => { t.ro = 16; return t.ro; },
	dnew: (t) => Object.defineProperty(t, "a", { value: 2, ...full }).a,
	dx: (t) => Object.defineProperty(t, "x", { value: 21, ...full }).x,
	dro: (t) => Object.defineProperty(t, "ro", { value: 3, writable: false, enumerable: true, configurable: true }).ro,
	dhid: (t) => Object.defineProperty(t, "hid", { value: 4, writable: true, enumerable: false, configurable: true }).hid,
	dfix: (t) => Object.defineProperty(t, "fix", { value: 5 }).fix,
	dacc: (t) => Object.defineProperty(t, "acc", { get() { return this.x + 100; }, set(v) { this.x = v; }, enumerable: true, configurable: true }).acc,
	dsym: (t) => Object.defineProperty(t, NEW, { value: 6, ...full })[NEW],
	dsacc: (t) => Object.defineProperty(t, NEW, { get() { return this.x + 200; }, enumerable: true, configurable: true })[NEW],
	delx: (t) => { const r = Reflect.deleteProperty(t, "x"); return [r, t.x, "x" in t].map(String).join(); },
	delpx: (t) => { const r = Reflect.deleteProperty(t, "px"); return [r, t.px].map(String).join(); },
	delsym: (t) => { const r = Reflect.deleteProperty(t, SYM); return [r, t[SYM]].map(String).join(); },
	dela: (t) => { const r = Reflect.deleteProperty(t, "a"); return [r, t.a].map(String).join(); },
	has: (t) => ["x", "gx", "px", "a", "acc", "ro", "hid", SYM, NEW].map((k) => (k in t ? 1 : 0)).join(""),
	keys: (t) => keysOf(t),
	desc: (t) => ["x", "gx", "a", "acc", "ro", "hid", SYM, NEW].map((k) => descOf(t, k)).join("|"),
	inc: (t) => t.inc(), pinc: (t) => t.pinc(),
	incx: (t) => { t.x++; return t.x; }
};
const keysOf = (t) => Reflect.ownKeys(t).filter((k) => ["x", "gx", "sx", "px", "a", "acc", "ro", "hid", "fix", "deep", "list", "inc", "obj", "data", SYM, NEW].includes(k)).map(String).sort().join();
function descOf(t, k) {
	const d = Reflect.getOwnPropertyDescriptor(t, k);
	if (!d) return "-";
	const f = (d.enumerable ? "e" : "") + (d.configurable ? "c" : "");
	return "value" in d ? `${show(d.value)}:${f}${d.writable ? "w" : ""}` : `${d.get ? "g" : ""}${d.set ? "s" : ""}:${f}`;
}
const tryIt = (f) => { try { return show(f()); } catch (e) { return `E:${e?.code ?? e?.name}`; } };
export function act(t, op, heir) {
	if (!heir) return tryIt(() => OPS[op](t));
	const h = Object.create(t);
	return `${tryIt(() => OPS[op](h))} own=${tryIt(() => keysOf(h))} x=${tryIt(() => h.x)}`;
}
export const FACETS = {
	x: (t) => t.x, gx: (t) => t.gx, px: (t) => t.px, pgx: (t) => t.pgx, a: (t) => t.a, acc: (t) => t.acc, ro: (t) => t.ro, hid: (t) => t.hid, fix: (t) => t.fix,
	sym: (t) => t[SYM], nw: (t) => t[NEW], has: OPS.has, keys: keysOf,
	dx: (t) => descOf(t, "x"), da: (t) => descOf(t, "a"), dacc: (t) => descOf(t, "acc"), dro: (t) => descOf(t, "ro"), dhid: (t) => descOf(t, "hid"), dfix: (t) => descOf(t, "fix"), dnw: (t) => descOf(t, NEW)
};
export function dump(t) { const o = {}; for (const k of Object.keys(FACETS)) o[k] = tryIt(() => FACETS[k](t)); return JSON.stringify(o); }
export const pick = (root, target) => target === "root" ? root : target === "data" ? root.data : target === "obj" ? root.data.obj : root.data.obj.deep;
export const TARGETS = ["root", "data", "obj", "deep"];
