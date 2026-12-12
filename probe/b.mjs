import path from "node:path"; import { pathToFileURL } from "node:url"; import { writeFileSync } from "node:fs";
const root = path.resolve(process.argv[2]), out = process.argv[3]; const FX = path.join(root, "probe-fx2");
const slothlet = (await import(pathToFileURL(path.join(root, "index.mjs")).href)).default;
process.on("unhandledRejection", (e) => console.log("UNHANDLED", String(e).slice(0, 200)));
const R = {}; const rec = (k, v) => { R[k] = typeof v === "string" ? v : JSON.stringify(v); };
const t = (f) => { try { return f(); } catch (e) { return "E:" + (e?.code ?? e?.name); } };
const ta = async (f) => { try { return await f(); } catch (e) { return "E:" + (e?.code ?? e?.message); } };
const load = (cfg, permissions) => slothlet({ base: path.join(FX, "api"), mode: cfg.mode, runtime: cfg.rt, silent: true, ...(permissions ? { permissions } : {}) });
const warm = async (r) => { await r.data; await r.data.obj; await r.data.gate; await r.ind; await r.ind.acc; await r.two; await r.own; };
const run = (api, f, iso = "full") => api.slothlet.context.scope({ context: {}, isolation: iso, self: true, fn: f });
const add = (v, n) => v.slothlet.api.add("ex" + n, path.join(FX, "extra" + n));
for (const mode of ["eager", "lazy"]) for (const rt of ["async", "live"]) for (const perm of ["off", "on"]) {
	const cfg = { mode, rt }; const C = `${mode}/${rt}/${perm}`; const P = perm === "on" ? { mode: "on", policy: "allow", rules: [{ caller: "**", target: "**:write", effect: "allow" }] } : null;
	const each = async (name, f, p = P) => { const api = await load(cfg, p); try { await warm(api); await Promise.race([f(api, (k, v) => rec(`${name}${k ? "." + k : ""} | ${C}`, v)), new Promise((_, r) => setTimeout(() => r(new Error("TIMEOUT")), 8000))]); } catch (e) { rec(`${name}.THREW | ${C}`, String(e?.code ?? e).slice(0, 200)); } finally { await Promise.race([api.slothlet.shutdown().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]); } };
	for (const tree of ["shared", "own"]) {
		const fk = async (v, n = 1) => { if (tree === "own") { await add(v, n); await warm(v); } };
		for (const how of ["heldFreeze", "heldSeal", "heldPrevent", "heldDefine", "heldDelete", "heldProto", "heirGet", "heirSet", "heirData", "heirSelfGet", "superGet"])
			await each(`cap2.${tree}.${how}`, async (api, r) => { await api.ind.capture(); await run(api, async (v) => { await fk(v); r("ret", await ta(() => v.ind.go2(how))); r("runX", t(() => v.data.obj.x)); }); r("instX", api.data.obj.x); r("inst", [Object.isFrozen(api.data.obj), Object.isExtensible(api.data.obj), Object.keys(api.data.obj).join()].join()); });
		for (const how of ["tag", "timer", "reduce", "sym"]) await each(`hand2.${tree}.${how}`, async (api, r) => { await run(api, async (v) => { await fk(v); r("ret", await v.data.hand(how)); const p = await v.data.getPriv(); p.n = 5; }); r("instance", await api.data.privN()); });
		await each(`hand2.${tree}.siblingSeesModuleState`, async (api, r) => { await run(api, async (v) => { await fk(v); await v.data.touchPriv(); (await v.data.getPriv()).n = 5; }); await run(api, async (w) => { await fk(w); r("laterRun", (await w.data.getPriv()).n); }); });
		await each(`hand2.${tree}.hostAccessorsCarried`, async (api, r) => { let c = 0; Object.defineProperty(api.data, "acc", { get() { c++; return this === api.data ? "inst" : "other"; }, configurable: true, enumerable: true }); await run(api, async (v) => { await fk(v); r("runsAtOpen", c); r("read", v.data.acc); r("count", c); }); });
	}
	// --- who may write what a module created
	if (perm === "on") {
		const NP = { mode: "on", policy: "allow", rules: [] };
		for (const st of ["instance", "run", "runOwn", "nestedOwn", "nestedOwnOfOwn"]) await each(`own.${st}`, async (api, r) => { r("make", await ta(async () => { await api.slothlet.api.add("thiefm", path.join(FX, "mods/thief")); await api.slothlet.api.add("ownm", path.join(FX, "mods/own")); return api.ownm.make(); })); const g = async (v) => { await warm(v); r("rewriteFirst", await ta(() => v.ownm.rewrite())); r("steal", await ta(() => v.thiefm.steal())); r("rewrite", await ta(() => v.ownm.rewrite())); };
			if (st === "instance") return g(api); await run(api, async (v) => { if (st === "run") return g(v); if (st === "runOwn") { await add(v, 1); return g(v); } if (st === "nestedOwnOfOwn") { await add(v, 1); v.slothlet.event.on("tick", () => {}); } await run(api, async (w) => { await add(w, 2); await g(w); }); }); }, NP);
		const hows = ["set", "data", "defData", "del", "heirSet", "reflectSet", "heir2Set", "super", "class", "get", "heirGet", "reflectGet", "superGet", "plain", "heirPlain", "heirCall"];
		const RULES = { denyWrite: [{ caller: "thief.**", target: "data.**:write", effect: "deny" }], denyCall: [{ caller: "thief.**", target: "data.**:call", effect: "deny" }], denyAll: [{ caller: "thief.**", target: "data.**", effect: "deny" }, { caller: "thief.**", target: "data", effect: "deny" }], none: [] };
		for (const [rn, rules] of Object.entries(RULES)) for (const st of ["instance", "run", "runOwn"]) for (const from of ["self", "held"]) await each(`gate.${rn}.${st}.${from}`, async (api, r) => {
			await api.thief.capture(); for (const x of rules) api.slothlet.permissions.rules.add(x);
			const g = async (v) => { for (const how of hows) { const c0 = await api.data.calls(); const a = await ta(() => v.thief.tryGate(how, from)); r(how, `${a} ran=${(await api.data.calls()) - c0}`); } r("hid", await ta(() => v.thief.hid(from))); };
			if (st === "instance") await g(api); else await run(api, async (v) => { if (st === "runOwn") { await add(v, 1); await warm(v); } await g(v); }); r("state", await api.data.stv()); }, NP);
	}
}
writeFileSync(out, JSON.stringify(R)); console.log("b rows", Object.keys(R).length); process.exit(0);
