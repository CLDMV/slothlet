import { self } from "@cldmv/slothlet/runtime";
export const obj = { x: 7 };
const st = { v: "init", calls: 0 };
export const gate = { set cs(v) { st.v = v; st.calls++; }, get cg() { st.calls++; return "secret"; }, plain: "p", m() { return "m"; } };
export const _hid = "hidden";
const priv = { n: 1, in: { m: 1 } };
let keptValue = null;
export function stv() { return st.v; }
export function calls() { return st.calls; }
export function getPriv() { return priv; }
export function privN() { return priv.n; }
export function touchPriv() { return self.two.look(priv); }
export function echo(v) { return v; }
export function box(v) { return { x: v }; }
export function keep(v) { keptValue = v; }
export function keepIn(v) { keptValue = v.i; }
export function kept() { return keptValue; }
export function keptN() { return keptValue.n; }

export async function hand(how) {
	switch (how) {
		case "tag": return self.two.look`${priv}`;
		case "timer": return new Promise((r) => setTimeout(() => r(self.two.look(priv)), 1));
		case "reduce": return [priv].map(self.two.look).length;
		case "sym": return Reflect.apply(self.two.look, null, [priv]);
	}
}
