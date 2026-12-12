// a run already open, a member defined afterwards
import path from "node:path"; import { pathToFileURL } from "node:url"; import { writeFileSync } from "node:fs";
const root = path.resolve(process.argv[2]), out = process.argv[3]; const FX = path.join(root, "probe-fx");
const slothlet = (await import(pathToFileURL(path.join(root, "index.mjs")).href)).default; const { pick } = await import(pathToFileURL(path.join(FX, "lib/ops.mjs")).href);
process.on("unhandledRejection", (e) => console.log("UNHANDLED", String(e).slice(0, 200)));
const R = {}; const S = Symbol.for("rv.late"); const t = (f) => { try { const r = f(); return typeof r === "object" && r ? "{}" : String(r); } catch (e) { return "E:" + (e.code ?? e.name); } };
const OLD = { value: { value: 9, writable: true, enumerable: true, configurable: true }, getter: { get: () => 9, enumerable: true, configurable: true }, hiddenGetter: { get: () => 9, enumerable: false, configurable: true }, setterOnly: { set() {}, enumerable: true, configurable: true } };
const look = (o, k) => [t(() => o[k]), "in=" + t(() => k in o), "keys=" + t(() => Reflect.ownKeys(o).includes(k)), "desc=" + t(() => { const d = Object.getOwnPropertyDescriptor(o, k); return d ? Object.keys(d)[0] : "-"; })].join(" ");

const at = (r, g) => g === "root" ? r : g === "data" ? r.data : g === "plain" ? r.data.plain : g === "plainDeep" ? r.data.plain.deep : g === "plainDeeper" ? r.data.plain.deep.er : g === "obj" ? r.data.obj : r.data.obj.deep;
const HOW = { assign: (o, k) => { o[k] = 9; }, value: (o, k) => Object.defineProperty(o, k, OLD.value), getter: (o, k) => Object.defineProperty(o, k, OLD.getter), del: (o, k) => { delete o[k]; } };
for (const mode of ["eager", "lazy"]) for (const rt of ["async", "live"]) for (const iso of ["full"]) for (const g of ["root", "data", "plain", "plainDeep", "plainDeeper", "obj", "objDeep"]) for (const [hn, f] of Object.entries(HOW)) for (const key of ["late", S, "x"]) for (const who of ["host", "R1view", "R1api"]) {
	if (g === "root" && key === "x") continue; if (hn === "del" && key !== "x") continue;
	const api = await slothlet({ base: path.join(FX, "api"), mode, runtime: rt, silent: true });
	try {
		await api.data; await api.data.obj; await api.data.obj.deep; const gate = Promise.withResolvers();
		const scope = (fn) => api.slothlet.context.scope({ context: {}, isolation: iso, self: true, fn });
		const p = scope(async (v) => { await gate.promise; return look(at(v, g), key); });
		if (who === "host") f(at(api, g), key); else await scope(async (v) => { f(at(who === "R1view" ? v : api, g), key); });
		gate.resolve(); R[`full ${who} ${hn} ${g}.${typeof key === "symbol" ? "sym" : key} | ${mode}/${rt}`] = `run: ${await p} // inst: ${look(at(api, g), key)}`;
	} catch (e) { R[`full ${who} ${hn} ${g} ${String(key)} THREW | ${mode}/${rt}`] = String(e.code ?? e).slice(0, 150); }
	await api.slothlet.shutdown();
}
writeFileSync(out, JSON.stringify(R)); console.log("c rows", Object.keys(R).length); process.exit(0);
