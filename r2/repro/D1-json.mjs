// D1: JSON.stringify of an object read through self, after the run wrote a member. "reads" is the same data by plain reads.
import { repro } from "./_harness.mjs";
const files = { "api/data/data.mjs": "export const obj = { x: 7, deep: { a: 1 }, list: [1, 2] };\n", "extra/extra.mjs": "export const hi = () => 1;\n",
	"api/user/user.mjs": `import { self } from "@cldmv/slothlet/runtime";
const plain = (v) => Array.isArray(v) ? Array.from({ length: v.length }, (_, i) => plain(v[i])) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).map((k) => [k, plain(v[k])])) : v;
export async function go(how) { await self.data; const o = self.data.obj; await o.deep; await o.list;
	if (how === "change") o.x = 5; if (how === "add") o.z = 1; if (how === "nested") o.deep.b = 2; if (how === "push") o.list.push(3); if (how === "index") o.list[0] = 9; if (how === "delete") delete o.x;
	const p = self.data.obj; return "json " + JSON.stringify(p) + " | reads " + JSON.stringify(plain(p)) + " | part " + JSON.stringify(how === "nested" ? p.deep : how === "push" || how === "index" ? p.list : null); }\n` };
const want = { none: ['{"x":7,"deep":{"a":1},"list":[1,2]}', "null"], change: ['{"x":5,"deep":{"a":1},"list":[1,2]}', "null"], add: ['{"x":7,"deep":{"a":1},"list":[1,2],"z":1}', "null"], nested: ['{"x":7,"deep":{"a":1,"b":2},"list":[1,2]}', '{"a":1,"b":2}'], push: ['{"x":7,"deep":{"a":1},"list":[1,2,3]}', "[1,2,3]"], index: ['{"x":7,"deep":{"a":1},"list":[9,2]}', "[9,2]"], delete: ['{"deep":{"a":1},"list":[1,2]}', "null"] };
const expected = {}; for (const [h, [j, p]] of Object.entries(want)) { expected[`control: no run, ${h}`] = expected[`full run, ${h}`] = `json ${j} | reads ${j} | part ${p}`; }
await repro(import.meta.url, { files, expected, async probe({ load, full, row }) {
	for (const h of Object.keys(want)) for (const run of [false, true]) { const api = await load(); await api.data; await api.data.obj; await api.user; await row(`${run ? "full run" : "control: no run"}, ${h}`, () => run ? full(api, () => api.user.go(h)) : api.user.go(h)); }
} });
