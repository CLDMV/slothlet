// Inside a full-isolation run a module can also reach the api through its hook handler's `api` argument and through
// slothlet.diag.api(). Does a write made through either reach the instance?
// Run: node module-api-in-run.mjs next=<tree> v324=<folder with node_modules/@cldmv/slothlet>
// A cell reads: what the write answered; what `self` reads in the run; what the host reads on the instance afterwards.
import path from "node:path"; import { existsSync } from "node:fs"; import { pathToFileURL } from "node:url";
import { repro, NA, attempt } from "./_harness.mjs";
const OPS = ["top", "nested", "delete", "define"];
const files = {
	"extra/hello.mjs": "export function hello() { return 1; }\n",
	"api/store/store.mjs": "export const conf = { x: 1, y: 1 };\nexport function ping() { return 1; }\n",
	"api/mod/mod.mjs": `import { self } from "@cldmv/slothlet/runtime";
const G = (globalThis.__rvCell ??= {});
function make(root, op) {
	try {
		if (op === "top") root.topKey = 5;
		else if (op === "nested") root.store.conf.x = 5;
		else if (op === "delete") { if (!delete root.store.conf.y) return "refused"; }
		else Object.defineProperty(root.store.conf, "d", { value: 5, writable: true, enumerable: true, configurable: true });
		return "done";
	} catch (e) { return "throws " + (e?.code ?? e?.name); }
}
export async function arm() { await self.store.ping(); self.slothlet.hook.on("store.ping:before", ({ api }) => { if (G.op) { const op = G.op; G.op = null; G.r = make(api, op); } }); return true; }
export async function go(route, op) {
	if (route === "self") return make(self, op);
	if (route === "diag") return make(self.slothlet.diag.api(), op);
	G.r = "handler did not run"; G.op = op; await self.store.ping(); G.op = null; return G.r;
}
export function seen(op) { const c = self.store.conf; return op === "top" ? self.topKey === 5 : op === "nested" ? c.x === 5 : op === "delete" ? !("y" in c) : c.d === 5; }
`
};
const base = [{ caller: "mod.**", target: "slothlet.diag.**", effect: "allow" }, { caller: "mod.**", target: "slothlet.hook.**", effect: "allow" }, { caller: "mod.**", target: "store.ping:before", effect: "allow" }];
const write = (effect) => [...base, { caller: "mod.**", target: "topKey:write", effect }, { caller: "mod.**", target: "store.**:write", effect }];
const PERMS = { off: null, allowed: write("allow"), denied: write("deny") };
const WHEN = ["outside any run", "full run", "full run with its own tree"];
const expected = {};
for (const perm of Object.keys(PERMS)) for (const when of WHEN) for (const route of ["self", "diag", "hook"]) for (const op of OPS)
	expected[`${route === "self" || when === WHEN[0] ? "control: " : ""}${perm}, ${when}, ${route}, ${op}`] = perm === "denied" ? "throws PERMISSION_DENIED; run unchanged; instance unchanged" : `done; run changed; instance ${when === WHEN[0] ? "changed" : "unchanged"}`;
await repro(import.meta.url, { files, expected, async probe({ full, row, own, v3, mode }) {
	const tree = process.env.RV_TREE; const dev = existsSync(path.join(tree, "src"));
	const pkg = dev ? tree : path.join(tree, "node_modules/@cldmv/slothlet"); const slothlet = (await import(pathToFileURL(path.join(pkg, "index.mjs")).href)).default;
	const dir = path.join(tree, "tmp", `rv-module-api-in-run-${process.pid}`, "api");
	const runtime = (globalThis.__rvTurn = (globalThis.__rvTurn ?? -1) + 1) % 2 === 0 ? "async" : "live";
	for (const [perm, rules] of Object.entries(PERMS)) for (const when of WHEN) for (const route of ["self", "diag", "hook"]) {
		const name = (op) => `${route === "self" || when === WHEN[0] ? "control: " : ""}${perm}, ${when}, ${route}, ${op}`;
		const permissions = rules && (v3 ? { enabled: true, defaultPolicy: "allow", rules } : { mode: "on", policy: "allow", rules });
		let api; const cells = {}; let failed = null;
		const changed = (b) => (b ? "changed" : "unchanged");
		try {
			api = await slothlet({ base: dir, mode, runtime, silent: true, diagnostics: true, hook: true, ...(permissions ? { permissions } : {}) });
			await api.store.ping(); await api.mod.arm();
			const all = async () => { for (const op of OPS) { const r = await attempt(() => api.mod.go(route, op)); const s = await attempt(async () => changed(await api.mod.seen(op))); cells[op] = `${r}; run ${s}`; } return 1; };
			if (when === WHEN[0]) await all();
			else await full(api, async () => { if (when === WHEN[2]) { if (!(await own(api))) { failed = NA; return; } await api.store.ping(); await api.mod.seen("top"); } await all(); });
			const c = api.store.conf; const now = { top: api.topKey === 5, nested: c.x === 5, delete: !("y" in c), define: c.d === 5 };
			for (const op of OPS) if (cells[op]) cells[op] += `; instance ${changed(now[op])}`;
		} catch (e) { failed ??= `setup throws ${e?.code ?? e?.name}: ${String(e?.message).slice(0, 120)}`; }
		for (const op of OPS) await row(name(op), () => failed ?? cells[op] ?? "(no answer)");
		try { await api?.shutdown?.(); } catch { /* not under test */ }
	}
} });
