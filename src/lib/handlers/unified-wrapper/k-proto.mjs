// SCRATCH PROTOTYPE, only for measuring (DESIGN-A3.md, versions 2 and 3). Never ship.
// SLOTHLET_K: unset = as before | strict (version 2) | file | place | module (version 3, by who counts as the giver)
// SLOTHLET_K_OUT=0: no lookup outside runs (gap 3 stays open). SLOTHLET_K_CAP: frames captured per new object (default 4).
import { util } from "#helpers/platform";
import { ownReaction } from "#helpers/promise-context";
import { PrototypeFunctions } from "#helpers/intrinsics";
import { readStack } from "#helpers/stack-read";
import { handOutRaw, handOutSettled, kHook, isRawRunView, rawBehind } from "#helpers/run-snapshot";
const env = globalThis.process?.env ?? {};
const MODE = { strict: 1, file: 2, place: 3, module: 4 }[env.SLOTHLET_K] ?? 0, CAP = Number(env.SLOTHLET_K_CAP ?? 4), OUT = env.SLOTHLET_K_OUT !== "0";
const isProxy = util.types.isProxy, isPromise = util.types.isPromise;
/** `pass`: the next node call is one a run's view makes. `ambient`, `nodeWrapperOf`: set by run.mjs. */
export const K = { mode: MODE, out: OUT, pass: false, ambient: null, frameDefiner: null, nodeWrapperOf: null, stats: { captures: 0, mismatches: 0, definers: 0 }, debug: null, returned: () => {} };
globalThis.__K = K;
/** object -> the run it was first passed by the host in (0 = outside every run), or -1 when a call returned it first. */
const CROSSED = new WeakMap();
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
const who = (slothlet) => slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID) ?? null;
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
	if (CROSSED.get(o) !== snap.kId) return;
	const n = noteOf(snap, o), c = keysOf(target).coarse;
	if (n.host === null) n.host = new Set([c]); else n.host.add(c);
}
function moduleGave(snap, o, from, target, skip) {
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
/** `{ req }`: a plain holder of an object the host gave. */
function held(snap, o, each) {
	if (!snap.kHosted) return;
	const p = Reflect.getPrototypeOf(o);
	if (p !== Object.prototype && p !== null && !Array.isArray(o)) return;
	for (const key of Object.keys(o)) { const d = Reflect.getOwnPropertyDescriptor(o, key); if (d !== undefined && raw(d.value) && snap.kNotes.get(d.value)?.host) each(d.value); }
}
// --- calls through a run's view ---
export function kRunArgs(slothlet, snap, real, args, skip) {
	// A call a nested run's view forwards makes no note in the outer run.
	const forwarded = K.pass;
	K.pass = false;
	if (snap === null || snap.closed) return null;
	const target = K.nodeWrapperOf(real); let from;
	for (let i = 0; !forwarded && i < args.length; i++) {
		const o = args[i];
		if (!raw(o) || target === null || target === undefined) continue;
		if (from === undefined) from = who(slothlet);
		if (from?.currentWrapper) { moduleGave(snap, o, from.currentWrapper, target, skip); held(snap, o, (v) => moduleGave(snap, v, from.currentWrapper, target, skip)); continue; }
		if (from?.unresolved) continue;
		if (CROSSED.get(o) === undefined) { K.stats.definers++; const d = K.frameDefiner(slothlet.instanceID), leaf = d?.wrapper ?? d?.leaves?.[0]; if (d !== null && !(leaf && leaf.____slothlet !== slothlet)) continue; CROSSED.set(o, snap.kId); snap.kHosted = true; }
		hostGave(snap, o, target); held(snap, o, (v) => hostGave(snap, v, target));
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
	const places = PLACES.get(view);
	if (places === undefined || v === null || typeof v !== "object") return handOutRaw(snap, v);
	const n = snap.kNotes.get(v);
	if (n?.to && !n.host && !places.has(n.first)) {
		let w;
		for (const place of places) { const givers = n.to.get(place); if (givers === undefined) continue; w ??= who(snap.kOwner)?.currentWrapper ?? null; if (w !== null && givers.has(keysOf(w).giver)) return v; }
	}
	return placed(handOutRaw(snap, v), places);
}
if (MODE > 1) kHook.inner = inner;
function value(c, v, plain, view) {
	if (MODE < 2 || c.target == null) return pick(c, v, plain, view);
	c.snap.kOwner = c.slothlet;
	const out = pick(c, v, plain, view);
	return out !== null && typeof out === "object" ? placed(out, setOf(keysOf(c.target).place)) : out;
}
function pick(c, v, plain, view) {
	if (v === null || typeof v !== "object") return v;
	for (let i = 0; i < c.args.length; i++) if (c.args[i] === v) return v;
	const o = isRawRunView(v) ? rawBehind(v) : v;
	const n = c.snap.kNotes.get(o);
	if (n === undefined || c.target === null || c.target === undefined) return plain(v);
	if (n.host !== null) return n.host.has(keysOf(c.target).coarse) ? o : view(v);
	const givers = n.to?.get(keysOf(c.target).place);
	if (givers === undefined) return plain(v);
	if (c.from === undefined) c.from = who(c.slothlet);
	const w = c.from?.currentWrapper;
	return w && givers.has(keysOf(w).giver) ? o : plain(v);
}
// --- calls on the node itself: the host's through `api`, and a module's outside runs ---
export function kNodeArgs(wrapper, args, open) {
	if (!open && !OUT) return;
	const slothlet = wrapper.____slothlet; let snap;
	for (let i = 0; i < args.length; i++) {
		const o = args[i];
		if (!raw(o)) continue;
		const known = CROSSED.get(o);
		if (!open && known !== undefined) continue;
		// Outside every run the caller isn't asked (on live, with a call waiting, that is a stack read): whoever passes it, it is no host object of a run.
		if (snap === undefined) snap = open ? (K.ambient(slothlet)?.snap ?? null) : null;
		if (snap === null) { if (known === undefined && OUT) CROSSED.set(o, 0); continue; }
		if (known === undefined) { CROSSED.set(o, snap.kId); snap.kHosted = true; }
		hostGave(snap, o, wrapper); held(snap, o, (v) => hostGave(snap, v, wrapper));
	}
}
const returned = (v) => { if (raw(v) && CROSSED.get(v) === undefined) CROSSED.set(v, -1); };
const ignore = () => {};
if (MODE !== 0) K.returned = returned;
export function kNodeResult(wrapper, result, open) {
	if ((!open && !OUT) || result === null || typeof result !== "object") return;
	const promise = isPromise(result);
	if (!promise && (!raw(result) || CROSSED.get(result) !== undefined)) return;
	const slothlet = wrapper.____slothlet, inRun = open && (K.ambient(slothlet)?.snap ?? null) !== null;
	if (!inRun && !OUT) return;
	// For the test runs: while a run is open the value is noted in slothlet's own reaction (checkpointSettled), outside not at all.
	if (promise && env.SLOTHLET_K_PASSIVE === "1") return;
	if (promise) ownReaction(PrototypeFunctions.Promise.then, result, returned, ignore);
	else CROSSED.set(result, -1);
}
