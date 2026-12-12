// The fixture A3a, A3b, A3c and A5 share: `data` keeps objects in its own variables, `user` reaches them through `self`.
export const files = {
	"extra/extra.mjs": "export const hi = () => 1;\n",
	"api/two/two.mjs": "export function look(v) { return v ? 1 : 0; }\n",
	"api/data/data.mjs": `import { self } from "@cldmv/slothlet/runtime";
const priv = { n: 1 }; let kept = null; export const obj = { x: 7 };
export function getPriv() { return priv; } export function privN() { return priv.n; } export function touchPriv() { return self.two.look(priv); }
export function echo(v) { return v; } export function keep(v) { kept = v; } export function keepIn(v) { kept = v.i; } export function getKept() { return kept; }\n`,
	"api/user/user.mjs": `import { self } from "@cldmv/slothlet/runtime";
export function writeObj() { self.data.obj.x = 5; return self.data.obj.x; }
export async function setPriv(v) { const p = await self.data.getPriv(); p.n = v; return (await self.data.getPriv()).n; }
export async function touchThenSet(v) { await self.data.touchPriv(); return self.user.setPriv(v); }
export async function echo(v) { return (await self.data.echo(v)) === v; } export function keep(v) { return self.data.keep(v); }
export async function keepInSame(v) { await self.data.keepIn(v); return (await self.data.getKept()) === v.i; }
export async function setKept(v) { const k = await self.data.getKept(); k.n = v; return (await self.data.getKept()).n; }\n`
};
export const warm = async (api) => { await api.data; await api.data.obj; await api.two; await api.user; };
export const isolated = async (full, api) => { const r = await full(api, () => api.user.writeObj()); return `run ${r}, instance ${await api.data.obj.x}`; };
