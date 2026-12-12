// Shared by every repro here. Usage:
//   node A1.mjs next=<tree of bafb107b3> base=<tree of 3ed07d6ae> [more=<tree>]
// A tree is a checkout (src/, index.mjs, package.json) or a folder with node_modules/@cldmv/slothlet in it.
// Each tree runs in its own process, in eager/lazy x async/live. A row that starts with "control" proves the setup.
import path from "node:path"; import { existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url"; import { spawnSync } from "node:child_process";
export const NA = "n/a";
export const attempt = async (f) => { try { const v = await f(); return typeof v === "string" ? v : JSON.stringify(v) ?? "undefined"; } catch (e) { return `throws ${e?.code ?? e?.name}`; } };
export async function repro(url, { files, expected, probe }) {
	const id = path.basename(new URL(url).pathname, ".mjs");
	if (!process.env.RV_TREE) {
		const trees = process.argv.slice(2).map((a) => [a.slice(0, a.indexOf("=")), path.resolve(a.slice(a.indexOf("=") + 1))]); const got = {};
		for (const [label, tree] of trees) {
			const dev = existsSync(path.join(tree, "src"));
			const r = spawnSync(process.execPath, [...(dev ? ["--conditions=slothlet-dev"] : []), new URL(url).pathname], { env: { ...process.env, RV_TREE: tree }, encoding: "utf8", timeout: 1500000 });
			const line = r.stdout.split("\n").find((l) => l.startsWith("ROWS ")); got[label] = line ? JSON.parse(line.slice(5)) : { "(child failed)": { all: (r.stderr || r.stdout || String(r.signal)).slice(-600) } };
		}
		console.log(`\n## ${id}`);
		const rows = [...new Set([...Object.keys(expected), ...Object.values(got).flatMap((g) => Object.keys(g))])];
		for (const row of rows) { console.log(`${row}\n    expected ${expected[row]}`); for (const [label] of trees) { const by = got[label][row] ?? {}; const vals = new Map(); for (const [m, v] of Object.entries(by)) vals.set(v, [...(vals.get(v) ?? []), m]); for (const [v, ms] of vals.size ? vals : [["(no answer)", []]]) console.log(`    ${label.padEnd(10)} ${v === NA ? "n/a" : v === expected[row] ? "ok    " + v : "WRONG " + v}${vals.size > 1 ? "   [" + ms.join(" ") + "]" : ""}`); } }
		return;
	}
	const tree = process.env.RV_TREE, dev = existsSync(path.join(tree, "src")), pkg = dev ? tree : path.join(tree, "node_modules/@cldmv/slothlet");
	const v3 = JSON.parse(readFileSync(path.join(pkg, "package.json"), "utf8")).version.startsWith("3.");
	const slothlet = (await import(pathToFileURL(path.join(pkg, "index.mjs")).href)).default;
	const dir = path.join(tree, "tmp", `rv-${id}-${process.pid}`); process.env.RV_DIR = dir; const out = {};
	for (const [name, text] of Object.entries(files)) { const f = path.join(dir, name); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, text); }
	process.on("unhandledRejection", () => {});
	for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) {
		const open = []; const tag = `${mode}/${runtime}`;
		const load = async (rules, more = {}) => {
			const permissions = rules && (v3 ? { enabled: true, defaultPolicy: "allow", rules } : { mode: "on", policy: "allow", rules });
			const api = await slothlet({ [v3 ? "dir" : "base"]: path.join(dir, "api"), mode, runtime, silent: true, ...(permissions ? { permissions } : {}), ...more });
			open.push(api); return api;
		};
		// A full-isolation run. Nothing in a probe relies on the 4.0-only run view.
		const full = (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn });
		const row = async (name, f) => { (out[name] ??= {})[tag] = await Promise.race([attempt(f), new Promise((r) => setTimeout(r, 8000, "TIMEOUT"))]); };
		const own = async (api) => { if (v3) return false; await api.slothlet.api.add("rvextra", path.join(dir, "extra")); return true; };
		try { await probe({ load, full, row, own, v3, mode }); } catch (e) { (out["(probe failed)"] ??= {})[tag] = String(e?.stack ?? e).slice(0, 400); }
		for (const api of open) await Promise.race([Promise.resolve(api.slothlet.shutdown()).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
	}
	rmSync(dir, { recursive: true, force: true }); writeFileSync(1, "ROWS " + JSON.stringify(out) + "\n"); process.exit(0);
}
