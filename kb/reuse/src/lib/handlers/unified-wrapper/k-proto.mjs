// SCRATCH PROTOTYPE, only for measuring (DESIGN-A3.md, versions 2 and 3). Never ship.
// SLOTHLET_K: unset = as before | strict (version 2) | file | place | module (version 3, by who counts as the giver)
// SLOTHLET_K_OUT=0: no lookup outside runs (gap 3 stays open). SLOTHLET_K_CAP: frames captured per new object (default 4).
import { util } from "#helpers/platform";
import { ownReaction } from "#helpers/promise-context";
import { PrototypeFunctions } from "#helpers/intrinsics";
import { readStack } from "#helpers/stack-read";
import { handOutRaw, handOutSettled, kHook, isRawRunView, rawBehind } from "#helpers/run-snapshot";
const env = globalThis.process?.env ?? {};
const MODE = { strict: 1, file: 2, place: 3, module: 4, fresh: 5 }[env.SLOTHLET_K] ?? 0, CAP = Number(env.SLOTHLET_K_CAP ?? 4), OUT = env.SLOTHLET_K_OUT !== "0";
const WARN = env.SLOTHLET_K_WARN === "1", WARNLOG = env.SLOTHLET_K_WARNLOG;
const isProxy = util.types.isProxy, isPromise = util.types.isPromise;
/** `pass`: the next node call is one a run's view makes. `ambient`, `nodeWrapperOf`: set by run.mjs. */
export const K = { mode: MODE, out: OUT, pass: false, ambient: null, frameDefiner: null, nodeWrapperOf: null, stats: { captures: 0, mismatches: 0, definers: 0 }, debug: null, returned: () => {} };
globalThis.__K = K;
/** object -> the run it was first passed by the host in (0 = outside every run), or -1 when a call returned it first. */
const CROSSED = new WeakMap(), HOST = 1;
const open_ = (o) => { const c = CROSSED.get(o); return c === undefined || c === 0; };
const keys = new WeakMap();
const raw = (v) => v !== null && typeof v === "object" && !isProxy(v);
function keysOf(w) {
	let k = keys.get(w);
	if (k !== undefined) return k;
	const i = w.____slothletInternal, p = String(i.apiPath ?? ""), id = String(i.moduleID), file = String(w.____slothletInternal.filePath ?? p);
	const place = `${id}|${p.includes(".") ? p.slice(0, p.lastIndexOf(".")) : "=" + p}`;
	k = { coarse: id.startsWith("base_") ? `${id}|${p.split(".")[0]}` : id, place, giver: MODE === 2 ? file : MODE === 3 || id.startsWith("base_") ? null : id };
	k.giver ??= k.coarse;
	keys.set(w, k);
	return k;
}
const REUSE = env.SLOTHLET_K_REUSE !== "0", CHECK = env.SLOTHLET_K_CHECK === "1";
export const reuse = { entry: null, stats: { asked: 0, handed: 0, used: 0, missed: 0, checked: 0, differ: 0, freshUnknown: 0 }, list: [], said: [] };
globalThis.__KR = reuse; globalThis.__KRon = CHECK;
const ALWAYS = env.SLOTHLET_K_ALWAYS === "1";
if (CHECK && env.SLOTHLET_K_CHECKLOG) { const fs = globalThis.process.getBuiltinModule("node:fs"); globalThis.process.on("exit", () => { if (reuse.stats.asked) fs.appendFileSync(env.SLOTHLET_K_CHECKLOG, JSON.stringify({ at: globalThis.process.argv[1], stats: reuse.stats, list: reuse.list }) + "\n"); }); }
const name = (id) => (id === null || id === undefined ? "none" : id.unresolved ? "unknown" : (id.currentWrapper?.____slothletInternal?.apiPath ?? "host") + (id.ceiling ? ` under ${id.ceiling.wrapper?.____slothletInternal?.apiPath ?? id.ceiling.____slothletInternal?.apiPath ?? "?"}` : ""));
globalThis.__KRcheck = (handed, fresh) => { if (!CHECK) return; const s = reuse.stats, a = name(handed), b = name(fresh); s.checked++; if (a === b && (handed?.record ?? null) === (fresh?.record ?? null)) return; if (b === "unknown" && a !== b) s.freshUnknown++; else s.differ++; reuse.list.push(`${a} / ${b}${a === b ? " (other record)" : ""}`); };
const who = (slothlet, target) => {
	const cm = slothlet.contextManager; if (!cm?.getCallerIdentity) return null; reuse.stats.asked++;
	if (!REUSE || !cm.kIdentity || target === undefined) return cm.getCallerIdentity(slothlet.instanceID) ?? null;
	const got = cm.kIdentity(slothlet.instanceID); if (got === null) return null;
	reuse.entry = { wrapper: target, entry: got }; reuse.stats.handed++; if (CHECK) reuse.said.push(name(got.identity)); return got.identity ?? null;
};
const OWN = import.meta.url.slice(0, import.meta.url.indexOf("/lib/handlers/") + 5);
/** The file of the innermost frame that is not slothlet's. */
const firstFile = (_e, sites) => {
	for (let i = 0; i < sites.length; i++) { const f = sites[i].getFileName(); if (f && !f.startsWith(OWN) && !f.startsWith("node:")) return { f, i }; }
	return { f: null, i: sites.length };
};
/** Whether the code passing the object is in the calling leaf's own file. */
function runsInFile(w, skip) {
	K.stats.captures++;
	const got = readStack(firstFile, { limit: CAP, skip })?.value;
	if (K.debug) K.debug(got);
	if (!got?.f) { K.stats.mismatches++; return false; }
	let f = got.f; const q = f.indexOf("?"); if (q >= 0) f = f.slice(0, q); if (f.startsWith("file://")) f = f.slice(7);
	const at = w.____slothletInternal.filePath, ok = f === at || f.startsWith(at + "/");
	if (!ok) K.stats.mismatches++;
	return ok;
}
const noteOf = (snap, o) => { let n = snap.kNotes.get(o); if (n === undefined) snap.kNotes.set(o, (n = { host: null, first: null, to: null, asked: null })); return n; };
function hostGave(snap, o, target) {
	if (CROSSED.get(o) !== HOST) return;
	const n = noteOf(snap, o), c = keysOf(target).coarse;
	if (n.host === null) n.host = new Set([c]); else n.host.add(c);
}
function moduleGave(snap, o, from, target, skip) {
	if (WARN) noteOf(snap, o).by ??= keysOf(from).coarse;
	if (MODE === 5) return freshGave(snap, o, from, target);
	// Passed by a module first: never the host's, also when the host passes it later.
	if (CROSSED.get(o) === undefined) CROSSED.set(o, -2);
	const f = keysOf(from), t = keysOf(target);
	let n = snap.kNotes.get(o);
	if (n !== undefined && n.host !== null) { if (n.host.has(f.coarse)) n.host.add(t.coarse); return; }
	// An object a call through `api` returned is the instance's: no module gives it.
	if (MODE === 1 || CROSSED.get(o) === -1) return;
	if (n === undefined) n = noteOf(snap, o);
	n.first ??= f.place;
	if (n.first === t.place) return;
	let givers = n.to?.get(t.place);
	if (givers?.has(f.giver)) return;
	// One capture per object and passing leaf.
	n.asked ??= new Map();
	let ok = n.asked.get(from);
	if (ok === undefined) n.asked.set(from, (ok = runsInFile(from, skip)));
	if (!ok) return;
	if (givers === undefined) (n.to ??= new Map()).set(t.place, (givers = new Set()));
	givers.add(f.giver);
}
/**
 * "fresh": an object slothlet sees for the first time when a module passes it, in this run, is itself for everyone in the run,
 * except where the module that passed it first hands it out.
 */
function freshGave(snap, o, from, target) {
	const f = keysOf(from).coarse, t = keysOf(target).coarse, known = CROSSED.get(o); let n = snap.kNotes.get(o);
	if (known === undefined) { CROSSED.set(o, -2); n = noteOf(snap, o); n.host = new Set([t]); n.owner = f; snap.kHosted = true; return; }
	if (n === undefined || n.host === null) return;
	if (n.owner !== undefined || n.host.has(f)) n.host.add(t);
}
/** Plain objects with more members than this, and longer lists, aren't looked into. */
const HOLD = env.SLOTHLET_K_HOLD ?? "read"; // "scan": look into what is passed, up to FEW members | "read": decide when a member is read from the returned holder | "none"
/** Views of a holder a module passed in this run, and of what was read out of one. */
const FROM_PASSED = new WeakSet();
const FEW = 64, BIG = new WeakSet();
/** `{ req }`: the objects a small plain holder holds directly. */
function inside(o, each) {
	if (HOLD !== "scan") return;
	if (Array.isArray(o)) { if (o.length > FEW) return; } else { const p = Reflect.getPrototypeOf(o); if ((p !== Object.prototype && p !== null) || BIG.has(o)) return; }
	const keys = Object.keys(o);
	if (keys.length > FEW) { BIG.add(o); return; }
	for (const key of keys) { const d = Reflect.getOwnPropertyDescriptor(o, key); if (d !== undefined && raw(d.value)) each(d.value); }
}
function held(snap, o, each) { if (snap.kHosted) inside(o, (v) => { if (snap.kNotes.get(v)?.host) each(v); }); }
/** Holds an object a call returned, or a module passed: a module's own. Handing out the holder as itself would hand that out too. */
function holdsModules(o) { let found = false; inside(o, (v) => { if (CROSSED.get(v) < 0) found = true; }); return found; }
const NEAR = env.SLOTHLET_K_NEAR !== "0", ASK = env.SLOTHLET_K_ASK === "1", FRAMES = Number(env.SLOTHLET_K_FRAMES ?? 8);
const dirsOf = (slothlet) => { const list = [slothlet.config?.base, ...(slothlet.handlers?.apiManager?.state?.addHistory ?? []).map((h) => h.folderPath)]; return list.filter((d) => typeof d === "string").map((d) => (d.endsWith("/") ? d : d + "/")); };
/** Whether one of the nearest frames outside slothlet is in a folder of this instance (true), none is (false), or a frame names no file (null). */
const nearFormat = (_e, sites) => {
	const files = []; for (let i = 0; i < sites.length; i++) { let f = sites[i].getFileName(); if (f?.startsWith(OWN) || f?.startsWith("node:")) continue; if (!f) { files.push(sites[i].isNative?.() || sites[i].isPromiseAll?.() ? "" : null); continue; } const q = f.indexOf("?"); if (q >= 0) f = f.slice(0, q); files.push(f.startsWith("file://") ? f.slice(7) : f); } return files;
};
function nearModule(slothlet, skip) {
	K.stats.captures++;
	const files = readStack(nearFormat, { limit: FRAMES, skip })?.value;
	if (!files || files.length === 0) return null;
	const dirs = dirsOf(slothlet);
	if (files.some((f) => f && dirs.some((d) => f.startsWith(d) || f + "/" === d || f === d.slice(0, -1)))) return true;
	return files.includes(null) ? null : false;
}
/** Nobody is named: is it the host? */
function isHost(slothlet, skip) {
	if (NEAR) return nearModule(slothlet, skip) === false;
	K.stats.definers++; const d = K.frameDefiner(slothlet.instanceID), leaf = d?.wrapper ?? d?.leaves?.[0];
	return d === null || Boolean(leaf && leaf.____slothlet !== slothlet);
}
// --- calls through a run's view ---
export function kRunArgs(slothlet, snap, real, args, skip) {
	// A call a nested run's view forwards makes no note in the outer run.
	const forwarded = K.pass;
	K.pass = false;
	if (snap === null || snap.closed) return null;
	const target = K.nodeWrapperOf(real); let from;
	if (ALWAYS && !forwarded && target) from = who(slothlet, target);
	for (let i = 0; !forwarded && i < args.length; i++) {
		const o = args[i];
		if (!raw(o) || target === null || target === undefined) continue;
		if (MODE === 1) {
			const known = CROSSED.get(o), n = snap.kNotes.get(o), to = keysOf(target).coarse;
			held(snap, o, (v) => snap.kNotes.get(v).host.add(to));
			const mine = HOLD === "read" && known < 0;
			if (mine && n?.passed !== true) noteOf(snap, o).passed = true;
			// Given in this run already: the receiver is added. A module's own: nothing to find out. Nobody is asked for either.
			if (n !== undefined && n.host !== null) { n.host.add(to); continue; }
			if (known < 0 && (!WARN || n?.by !== undefined)) continue;
			if (from === undefined) from = who(slothlet, target);
			if (from?.currentWrapper) { if (WARN) noteOf(snap, o).by ??= keysOf(from.currentWrapper).coarse; if (known === undefined) CROSSED.set(o, -2); if (HOLD === "read") noteOf(snap, o).passed = true; continue; }
			if (known < 0 || from?.unresolved) continue;
			if (known !== HOST) { if (holdsModules(o)) { CROSSED.set(o, -2); continue; } if (!isHost(slothlet, skip)) continue; CROSSED.set(o, HOST); }
			snap.kHosted = true; hostGave(snap, o, target); continue;
		}
		if (from === undefined) from = who(slothlet);
		if (from?.currentWrapper) { moduleGave(snap, o, from.currentWrapper, target, skip); held(snap, o, (v) => moduleGave(snap, v, from.currentWrapper, target, skip)); continue; }
		if (from?.unresolved) continue;
		if (open_(o)) { if (!isHost(slothlet, skip)) continue; CROSSED.set(o, HOST); }
		snap.kHosted = true; hostGave(snap, o, target); held(snap, o, (v) => hostGave(snap, v, target));
	}
	return { slothlet, snap, target, args, from };
}
export function kRunResult(c, result, plain, view) {
	if (c === null || c.snap.closed || result === null || typeof result !== "object") return plain(result);
	if (isPromise(result)) {
		if (c.from === undefined) c.from = who(c.slothlet);
		return handOutSettled(c.snap, result, (v) => value(c, v, plain, view));
	}
	return value(c, result, plain, view);
}
/** view -> the folders of the modules that returned it (or the view it was read from). */
const PLACES = new WeakMap();
const placed = (view, places) => { if (isRawRunView(view)) { const had = PLACES.get(view); if (had === undefined) PLACES.set(view, places); else if (had !== places) PLACES.set(view, new Set([...had, ...places])); } return view; };
const single = new Map();
const setOf = (place) => { let s = single.get(place); if (s === undefined) single.set(place, (s = new Set([place]))); return s; };
/** An object inside a view: itself for the giver, when the module the view came from was given it and it isn't that module's own. */
function inner(snap, view, v) {
	if (MODE === 1) {
		if (v === null || typeof v !== "object") return handOutRaw(snap, v);
		// An object the app gave in this run is itself, read from what a module it was given to returned (`box(o).x`), or out of
		// a holder a module passed in this run.
		const places = PLACES.get(view), passed = FROM_PASSED.has(view), given = snap.kNotes.get(v)?.host;
		if (given) { if (passed) return v; if (places !== undefined) for (const place of places) if (given.has(place)) return v; }
		const out = handOutRaw(snap, v); if (isRawRunView(out)) { if (passed) FROM_PASSED.add(out); if (places !== undefined) placed(out, places); } return out;
	}
	const places = PLACES.get(view);
	if (places === undefined || v === null || typeof v !== "object") return handOutRaw(snap, v);
	const n = snap.kNotes.get(v);
	if (MODE === 5) return n?.host && !places.has(n.owner) ? v : placed(handOutRaw(snap, v), places);
	if (n?.to && !n.host && !places.has(n.first)) {
		let w;
		for (const place of places) { const givers = n.to.get(place); if (givers === undefined) continue; w ??= who(snap.kOwner)?.currentWrapper ?? null; if (w !== null && givers.has(keysOf(w).giver)) return v; }
	}
	return placed(handOutRaw(snap, v), places);
}
if (MODE !== 0) kHook.inner = inner;
function value(c, v, plain, view) {
	if (MODE === 1 && c.target != null) {
		const got = pick(c, v, plain, view);
		if (isRawRunView(got)) { if (c.snap.kNotes.get(rawBehind(got))?.passed) FROM_PASSED.add(got); placed(got, setOf(keysOf(c.target).coarse)); }
		return got;
	}
	if ((MODE < 2 && !WARN) || c.target == null) return pick(c, v, plain, view);
	c.snap.kOwner = c.slothlet;
	const out = pick(c, v, plain, view);
	return out !== null && typeof out === "object" ? placed(out, setOf(MODE === 5 || MODE === 1 ? keysOf(c.target).coarse : keysOf(c.target).place)) : out;
}
function pick(c, v, plain, view) {
	if (v === null || typeof v !== "object") return v;
	for (let i = 0; i < c.args.length; i++) if (c.args[i] === v) return v;
	const o = isRawRunView(v) ? rawBehind(v) : v;
	const n = c.snap.kNotes.get(o);
	if (n === undefined || c.target === null || c.target === undefined) return plain(v);
	if (n.host !== null) return n.host.has(keysOf(c.target).coarse) && n.owner !== keysOf(c.target).coarse ? o : view(v);
	const givers = n.to?.get(keysOf(c.target).place);
	if (givers === undefined) return plain(v);
	if (c.from === undefined) c.from = who(c.slothlet);
	const w = c.from?.currentWrapper;
	return w && givers.has(keysOf(w).giver) ? o : plain(v);
}
// --- calls on the node itself: the host's through `api`, and a module's outside runs ---
export function kNodeArgs(wrapper, args, open) {
	if (!open && !OUT) return;
	const slothlet = wrapper.____slothlet; let snap, from;
	for (let i = 0; i < args.length; i++) {
		const o = args[i];
		if (!raw(o)) continue;
		const known = CROSSED.get(o);
		if (!open && known !== undefined) continue;
		// Outside every run the caller isn't asked (on live, with a call waiting, that is a stack read): whoever passes it, it is no host object of a run.
		if (snap === undefined) snap = open ? (K.ambient(slothlet)?.snap ?? null) : null;
		if (snap === null) { if (known === undefined && OUT) CROSSED.set(o, 0); continue; }
		if (known === undefined || known === 0) {
			// Module code that holds `api`: a named caller is asked for once more by the frames (a host callback inside a module's call is the host's).
			// Off by default: code that holds `api` is taken for the host.
			from ??= ASK ? (who(slothlet) ?? false) : false;
			if (from?.unresolved) continue;
			if (holdsModules(o)) { CROSSED.set(o, -2); continue; }
			if (from?.currentWrapper) { K.stats.definers++; const d = K.frameDefiner(slothlet.instanceID), leaf = d?.wrapper ?? d?.leaves?.[0]; if (d !== null && !(leaf && leaf.____slothlet !== slothlet)) { if (leaf) moduleGave(snap, o, from.currentWrapper, wrapper); continue; } }
			CROSSED.set(o, HOST);
		}
		snap.kHosted = true; hostGave(snap, o, wrapper); held(snap, o, (v) => hostGave(snap, v, wrapper));
	}
}
const returned = (v) => { if (raw(v) && open_(v)) CROSSED.set(v, -1); };
const ignore = () => {};
if (MODE !== 0) K.returned = returned;
export function kNodeResult(wrapper, result, open, args = []) {
	if ((!open && !OUT) || result === null || typeof result !== "object") return;
	const promise = isPromise(result);
	if (!promise && (!raw(result) || !open_(result) || args.includes(result))) return;
	const slothlet = wrapper.____slothlet, inRun = open && (K.ambient(slothlet)?.snap ?? null) !== null;
	if (!inRun && !OUT) return;
	// For the test runs: while a run is open the value is noted in slothlet's own reaction (checkpointSettled), outside not at all.
	if (promise && env.SLOTHLET_K_PASSIVE === "1") return;
	if (promise) ownReaction(PrototypeFunctions.Promise.then, result, (v) => { if (!args.includes(v)) returned(v); }, ignore);
	else CROSSED.set(result, -1);
}

// --- the warning: a write to the run's view of an object somebody passed in this run ---
const warned = new Map();
K.warned = warned;
if (WARN) {
	const fs = globalThis.process.getBuiltinModule("node:fs");
	kHook.write = (snap, rawObject, prop, view) => {
		const n = snap.kNotes.get(rawObject);
		if (n === undefined || (n.by === undefined && n.host === null)) return;
		// Back from the module that passed it: its own object, as if it had never been passed.
		if (n.by !== undefined && PLACES.get(view)?.has(n.by)) return;
		const places = PLACES.get(view), key = `${n.by ?? "the app"} > ${places === undefined ? "?" : [...places].join(",")} > ${String(prop)}`;
		const count = warned.get(key);
		if (count !== undefined) { warned.set(key, count + 1); if (!WARNLOG) return; } else warned.set(key, 1);
		if (WARNLOG) {
			const stack = String(new Error().stack).split("\n").slice(1).filter((l) => !/\/src\/lib\/|node_modules|node:/.test(l)).slice(0, 3).map((l) => l.trim().replace(/^at /, ""));
			fs.appendFileSync(WARNLOG, JSON.stringify({ key, stack }) + "\n");
		}
	};
}
