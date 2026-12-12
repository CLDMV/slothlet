// node --conditions=slothlet-dev fuzz.mjs <treeRoot> <seedStart> <count> <out>
import path from "node:path"; import { pathToFileURL } from "node:url"; import { appendFileSync, writeFileSync } from "node:fs";
const [root, seed0, count, out] = [path.resolve(process.argv[2]), +process.argv[3], +process.argv[4], process.argv[5]];
const FX = path.join(root, "probe-fx");
const slothlet = (await import(pathToFileURL(path.join(root, "index.mjs")).href)).default;
const L = await import(pathToFileURL(path.join(FX, "lib/ops.mjs")).href);
const { makeObj } = await import(pathToFileURL(path.join(FX, "lib/model.mjs")).href);
process.on("unhandledRejection", (e) => appendFileSync(out, JSON.stringify({ unhandled: String(e?.stack ?? e).slice(0, 400) }) + "\n"));
const READS = new Set(["rx","rgx","rpx","rpgx","rsym","rnew","racc","rsacc","has","keys","desc"]);
const METHOD = new Set(["inc", "pinc"]);
const ALLOPS = Object.keys(L.OPS);
const rng = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// ---------- plain twin
const makeRoot = () => ({ data: { obj: makeObj(), x: 7 } });
function clone(v, seen = new Map()) {
	if (v === null || typeof v !== "object" || v === Object.prototype || v === Array.prototype) return v;
	if (seen.has(v)) return seen.get(v);
	const c = Array.isArray(v) ? [] : {}; seen.set(v, c);
	Object.setPrototypeOf(c, clone(Object.getPrototypeOf(v), seen));
	for (const k of Reflect.ownKeys(v)) { const d = Reflect.getOwnPropertyDescriptor(v, k); if ("value" in d) d.value = clone(d.value, seen); Object.defineProperty(c, k, d); }
	return c;
}
const run = (tree, s) => { let t; try { t = L.pick(tree, s.target); } catch (e) { return "P"; } return L.act(t, s.op, s.heir); };
class Twin {
	constructor(iso) { this.iso = iso; this.w = { I: { tree: makeRoot() } }; }
	open(n, parent) { const p = parent ? this.w[parent] : null; this.w[n] = { name: n, parent, start: this.iso === "full" ? clone(this.treeOf(parent ?? "I")) : null, log: [], forked: false }; if (this.iso === "full") this.w[n].tree = clone(this.w[n].start); }
	treeOf(n) { const w = this.w[n]; if (n === "I" || w.tree) return w.tree; return this.treeOf(this.iso === "partial" ? this.forkedUp(w.parent) ?? "I" : w.parent); }
	forkedUp(n) { while (n && n !== "I") { if (this.w[n].forked) return n; n = this.w[n].parent; } return null; }
	hostTrees(n) { const t = [this.w.I.tree]; const f = n === "I" ? null : this.forkedUp(n); if (f) t.push(this.w[f].tree); return t; }
	fork(n) { const w = this.w[n]; if (w.forked) return; if (this.iso === "full") { w.tree = clone(w.start); for (const s of w.log) run(w.tree, s); } else w.tree = clone(this.treeOf(n)); w.forked = true; }
	step(s, denied) {
		if (denied) return "DENIED";
		const host = s.route === "api" || s.route === "held" || s.route === "hook";
		if (s.w === "I") return run(this.w.I.tree, s);
		if (host) { let r; for (const t of this.hostTrees(s.w)) r = run(t, s); if (!this.w[s.w].forked) this.w[s.w].log.push(s); return r; }
		const at = s.route === "capOuter" ? this.w[s.w].parent : s.w;
		const r = run(this.treeOf(at), s);
		if (this.iso === "full" && !this.w[at].forked) this.w[at].log.push(s);
		return r;
	}
	restart() { this.w.I.tree = makeRoot(); }
}
// ---------- real side
const warm = async (r) => { await r.data; await r.data.obj; await r.data.obj.deep; };
function agent() { const q = []; let wake = null; return { next: () => (q.length ? Promise.resolve(q.shift()) : new Promise((r) => (wake = r))), send(f) { return new Promise((res, rej) => { const c = f === null ? null : { f, res, rej }; if (f === null) res(); if (wake) { const w = wake; wake = null; w(c); } else q.push(c); }); } }; }
const timeout = (p, what) => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error("TIMEOUT " + what)), 8000); })]).finally(() => clearTimeout(t)); };
async function scenario(sc) {
	const { cfg } = sc; const mism = [];
	const deny = cfg.perm === "deny";
	const api = await slothlet({ base: path.join(FX, "api"), mode: cfg.mode, runtime: cfg.rt, silent: true,
		...(cfg.perm === "off" ? {} : { permissions: { mode: "on", policy: "allow", rules: deny
			? [{ caller: "ops.**", target: "data.**:write", effect: "deny" }, { caller: "ops.**", target: "data:write", effect: "deny" }]
			: [{ caller: "ops.**", target: "**:write", effect: "allow" }] } }) });
	const twin = new Twin(cfg.iso); const ag = {}; const done = []; const mask = new Set(); const heldH = {};
	let hookStep = null, hookOut; 
	try {
		await api.ops.capture("early");
		if (!sc.cold) await warm(api);
		api.slothlet.hook.on("data.ping:before", (p) => { if (hookStep) { const s = hookStep; hookStep = null; hookOut = L.act(L.pick(p.api ?? api, s.target), s.op, s.heir); } });
		const inside = (w, f) => timeout(w === "I" ? f(api) : ag[w].send(f), w);
		const doStep = (s) => inside(s.w, async (v) => {
			await warm(s.route === "api" || s.route === "held" ? api : v); if (s.w !== "I") await warm(api);
			switch (s.route) {
				case "api": return L.act(L.pick(api, s.target), s.op, s.heir);
				case "view": return L.act(L.pick(v, s.target), s.op, s.heir);
				case "held": return L.act(heldH[s.target], s.op, s.heir);
				case "hook": hookStep = s; hookOut = "NOHOOK"; await v.data.ping(); return hookOut;
				case "vRaw": return L.act(await v.data.giveRaw(), s.op, s.heir);
				case "vSelf": return L.act(await v.data.giveSelf(), s.op, s.heir);
				case "apiSelf": return await api.ops.act("self", s.target, s.op, s.heir);
				case "mRaw": return await v.ops.act("giveRaw", s.target, s.op, s.heir);
				case "mSelf": return await v.ops.act("giveSelf", s.target, s.op, s.heir);
				case "capOuter": return await v.ops.act("outer_" + twin.w[s.w].parent, s.target, s.op, s.heir);
				default: return await v.ops.act(s.route, s.target, s.op, s.heir);
			}
		});
		const compare = async (idx, label) => {
			let bad = false;
			for (const n of Object.keys(twin.w)) {
				const readers = n === "I" ? ["api", "mod"] : ["view", "mod", "api"];
				for (const rd of readers) for (const target of L.TARGETS) {
					const exp = rd === "api" && n !== "I" ? twin.hostTrees(n).at(-1) : twin.treeOf(n);
					let e; try { e = JSON.parse(L.dump(L.pick(exp, target))); } catch { e = null; }
					const got = await inside(n, async (v) => { const r = rd === "view" ? v : api; try { await warm(r); if (rd !== "mod") return JSON.parse(L.dump(L.pick(r, target))); return JSON.parse(await (n === "I" ? api : v).ops.dump(target)); } catch (er) { return { err: String(er?.code ?? er) }; } });
					if (!e) continue;
					const diff = {};
					for (const k of new Set([...Object.keys(e), ...Object.keys(got)])) if (got[k] !== e[k] && !mask.has(`${n}/${rd}/${target}/${k}`)) { diff[k] = [got[k], e[k]]; mask.add(`${n}/${rd}/${target}/${k}`); }
					if (Object.keys(diff).length) { bad = true; mism.push({ idx, s: label, at: `${n}/${rd}/${target}`, diff }); }
				}
			}
			return bad;
		};
		let idx = -1, captured = false;
		const cap = async () => { if (captured) return; captured = true; if (!sc.cold) { await api.ops.capture("cap"); await warm(api); for (const t of L.TARGETS) heldH[t] = L.pick(api, t); } };
		for (const s of sc.steps) {
			idx++;
			if (s.k === "open") {
				await cap();
				const a = (ag[s.n] = agent());
				const body = () => api.slothlet.context.scope({ context: { who: s.n }, isolation: cfg.iso, self: true, fn: async (view) => { for (;;) { const c = await a.next(); if (!c) break; try { c.res(await c.f(view)); } catch (e) { c.rej(e); } } } });
				if (s.parent) await inside(s.parent, async (v) => { await v.ops.capture("outer_" + s.parent); done.push(body()); }); else done.push(body());
				twin.open(s.n, s.parent);
				await inside(s.n, async () => 1);
			} else if (s.k === "fork") { await inside(s.n, async (v) => { await v.slothlet.api.add("extra_" + s.n, path.join(FX, s.n === "R1" ? "extra1" : "extra2")); if (s.ev) v.slothlet.event.on("tick", () => {}); }); twin.fork(s.n); }
			else if (s.k === "reload") await timeout(api.slothlet.reload(), "reload");
			else if (s.k === "restart") { await timeout(api.slothlet.restart(), "restart"); twin.restart(); }
			else {
				const mod = !["api", "view", "held", "hook", "vRaw", "vSelf"].includes(s.route);
				const denied = deny && mod && !s.heir && !READS.has(s.op) && !METHOD.has(s.op) && s.target !== "root";
				let got; try { got = await doStep(s); } catch (e) { got = "X:" + (e?.code ?? e?.message); }
				const exp = twin.step(s, denied);
				if (denied ? !/PERMISSION_DENIED/.test(got) : got !== exp) mism.push({ idx, s, at: "result", diff: { result: [got, exp] } });
				if (READS.has(s.op)) continue;
			}
			const before = mism.length; const bad = await compare(idx, s);
			if ((bad || mism.length > before || mism.some((m) => m.idx === idx)) && !s.k && sc.stop) break;
		}
	} catch (e) { mism.push({ idx: -9, s: { k: "harness" }, at: "harness", diff: { err: [String(e?.stack ?? e).slice(0, 500), ""] } }); }
	for (const n of Object.keys(ag).reverse()) ag[n].send(null);
	return { mism, api, done };
}
const SK = {
	plain: [["R1"]], forked: [["R1", null, 1]], sib: [["R1"], ["S"]], sibF: [["R1", null, 1], ["S"]],
	nest: [["R1"], ["R2", "R1"]], nestOF: [["R1", null, 1], ["R2", "R1"]], nestOFe: [["R1", null, 2], ["R2", "R1"]], nestNF: [["R1"], ["R2", "R1", 1]], nestBF: [["R1", null, 2], ["R2", "R1", 1]], nest3: [["R1"], ["R2", "R1"], ["R3", "R2"]]
};
export function gen(seed) {
	const r = rng(seed * 7919 + 13); const P = (a) => a[Math.floor(r() * a.length)];
	const iso = r() < 0.8 ? "full" : "partial";
	const cfg = { mode: P(["eager", "lazy"]), rt: P(["async", "live"]), iso, perm: P(["off", "off", "allow", "deny"]) };
	const sk = iso === "partial" ? P(["plain", "forked", "sib", "sibF"]) : P(Object.keys(SK));
	const cold = cfg.mode === "lazy" && r() < 0.15;
	const steps = []; const names = [];
	const op = () => P(ALLOPS); const tg = () => P(["obj", "obj", "obj", "data", "data", "deep", "root"]);
	for (let i = Math.floor(r() * 2.5); i > 0 && !cold; i--) steps.push({ w: "I", route: P(["api", "api", "self"]), target: tg(), op: P(ALLOPS.filter((o) => !READS.has(o))), heir: false });
	for (const [n, parent, f] of SK[sk]) { steps.push({ k: "open", n, parent }); if (f) steps.push({ k: "fork", n, ev: f === 2 }); names.push(n); }
	const ns = 1 + Math.floor(r() * 4);
	for (let i = 0; i < ns; i++) {
		const z = r();
		if (z < 0.05) { steps.push({ k: "reload" }); continue; } if (z < 0.07) { steps.push({ k: "restart" }); continue; }
		const w = r() < 0.12 ? "I" : P([names.at(-1), names.at(-1), P(names)]);
		if (z < 0.14 && w !== "I") { steps.push({ k: "fork", n: w }); continue; }
		const nested = SK[sk].find((e) => e[0] === w)?.[1];
		const route = w === "I" ? P(["api", "self", ...(cold ? [] : ["cap"])]) : P(["view", "self", "api", "hook", "apiSelf", "vRaw", "vSelf", "mRaw", "mSelf", "early", ...(cold ? [] : ["cap", "cap", "held"]), ...(nested ? ["capOuter"] : [])]);
		const heir = r() < 0.25;
		steps.push({ w, route, target: /Raw$|^vSelf|^mSelf/.test(route) ? "obj" : tg(), op: op(), heir });
	}
	return { seed, cfg, sk, cold, steps, stop: true };
}
let n = 0, wrong = 0; writeFileSync(out, "");
for (let seed = seed0; seed < seed0 + count; seed++) {
	const sc = gen(seed); const { mism, api, done } = await scenario(sc); n++;
	if (mism.length) { wrong++; appendFileSync(out, JSON.stringify({ seed, cfg: sc.cfg, sk: sc.sk, cold: sc.cold, steps: sc.steps, mism }) + "\n"); }
	const all = Promise.allSettled(done); await Promise.race([all, new Promise((r) => setTimeout(r, 300))]);
	try { await Promise.race([api?.slothlet?.shutdown(), new Promise((r) => setTimeout(r, 2000))]); } catch {}
}
console.log(path.basename(root), "scenarios", n, "with mismatch", wrong); process.exit(0);
