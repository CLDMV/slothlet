/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_release/reload-slope.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:00:00-08:00 (1796544000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Checks whether a reload releases what it replaces (#1041), two ways in one run.
 *
 * The liveness pass is the one that decides. A fresh instance is reloaded `livenessRounds` times; the moment each
 * reload is done, the walk takes every wrapper the round's tree holds as a WeakRef of its raw node (the subtree the
 * reload replaces — the whole api for a full reload, the reloaded module's subtree for a module reload). After a
 * forced collection, no wrapper a round before the last held may still be alive unless the last round's tree holds
 * it too: a reload may keep a wrapper by reusing it (the node takes the new value), and that one is alive because
 * the instance still answers through it. A reload that keeps what it replaced keeps the wrappers of every round
 * before the last — on the base branch 2–3 of them per round are still alive here, in every mode and reload kind.
 *
 * The slope pass is a second, looser check: the instance is reloaded `count` times, the heap sampled with a forced
 * collection after every batch, and the least-squares slope over the second half of the samples is reported. It
 * backs the liveness check with a byte figure (a leak grows the heap by the size of what every reload keeps; a run
 * that releases grows by what Node's own ESM records and the re-import tail cost — measured ≈ 45–68 KB/reload on
 * this fixture after the fix, in every mode and reload kind; the leak the fix removes measured ≈ 82 KB/reload over
 * it, eager, module reload, and ≈ 190–226 KB/reload, full reload and lazy module reload). Sampling noise around a
 * forced collection moves the slope by more than a small leak does, so it is a ceiling, not the assertion.
 *
 * Usage: node --expose-gc --conditions=slothlet-dev reload-slope.mjs <eager|lazy> <module|full> [count] [livenessRounds]
 */
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const [mode, kind, countArg, livenessArg] = process.argv.slice(2);
const count = Number(countArg ?? 150);
const livenessRounds = Number(livenessArg ?? 40);
if (mode !== "eager" && mode !== "lazy") throw new Error("mode must be eager or lazy");
if (kind !== "module" && kind !== "full") throw new Error("kind must be module or full");
const root = fileURLToPath(new URL("../api_test_lazy_unloaded_write/", import.meta.url));

const settle = async () => {
	for (let i = 0; i < 4; i++) {
		globalThis.gc();
		await new Promise((resolve) => setImmediate(resolve));
	}
};

// --- The slope pass: heap slope over `count` reloads, touched the way a consumer touches the api. ---
const api = await slothlet({ base: root + "base", mode, runtime: "async", silent: true });
await api.slothlet.api.add("holder", root + "holder", { id: "holder" });

const heap = async () => {
	await settle();
	return process.memoryUsage().heapUsed;
};
const touch = () => typeof api.holder.writeOwnInner + typeof api.holder.deep;

touch();
const samples = [[0, await heap()]];
for (let i = 1; i <= count; i++) {
	if (kind === "module") await api.slothlet.api.reload("holder");
	else await api.slothlet.reload();
	touch();
	if (i % 10 === 0) samples.push([i, await heap()]);
}
await api.slothlet.shutdown();

// Least squares over the second half of the samples: a single endpoint pair tracks one GC boundary; the fit
// averages the sawtooth out.
const half = samples.slice(Math.floor(samples.length / 2));
const n = half.length;
const sumX = half.reduce((acc, [i]) => acc + i, 0);
const sumY = half.reduce((acc, [, h]) => acc + h, 0);
const sumXY = half.reduce((acc, [i, h]) => acc + i * h, 0);
const sumXX = half.reduce((acc, [i]) => acc + i * i, 0);
const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
const slopeKB = slope / 1024;
const mb = (bytes) => (bytes / 1048576).toFixed(2);

// --- The liveness pass: no wrapper a round before the last held may outlive its round, unless the last round's
// tree holds it too. ---
const live = await slothlet({ base: root + "base", mode, runtime: "async", silent: true });
await live.slothlet.api.add("holder", root + "holder", { id: "holder" });
const refs = [];
const liveTouch = () => typeof live.holder.writeOwnInner + typeof live.holder.deep;

// The wrappers a tree holds, as WeakRefs of their raw nodes tagged with the round. The walk goes through the raw
// nodes' own members, the way materialize's collect and the release walk do, so it never runs a module's accessor
// or a user Proxy's traps; it does materialize a lazy tree as it captures.
const capture = (from, round) => {
	const seen = new Set();
	const visit = (node, depth) => {
		const raw = resolveWrapper(node);
		if (raw === null || raw === undefined || depth > 15 || seen.has(raw)) return;
		seen.add(raw);
		refs.push({ ref: new WeakRef(raw), round, apiPath: raw.____slothletInternal?.apiPath ?? null });
		let keys;
		try {
			keys = Reflect.ownKeys(raw);
		} catch {
			return;
		}
		for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
			let member;
			try {
				member = raw[ofList[ofIndex]];
			} catch {
				continue;
			}
			visit(member, depth + 1);
		}
	};
	// The api root is not itself a node, so a capture from it steps through its members; a capture from a subtree
	// starts at that subtree's wrapper.
	if (resolveWrapper(from) === null || resolveWrapper(from) === undefined) {
		let rootKeys;
		try {
			rootKeys = Reflect.ownKeys(from);
		} catch {
			return;
		}
		for (let ofIndex = 0, ofList = rootKeys; ofIndex < ofList.length; ofIndex++) {
			let member;
			try {
				member = from[ofList[ofIndex]];
			} catch {
				continue;
			}
			visit(member, 0);
		}
		return;
	}
	visit(from, 0);
};

liveTouch();
capture(kind === "module" ? live.holder : live, 0);
for (let i = 1; i <= livenessRounds; i++) {
	if (kind === "module") await live.slothlet.api.reload("holder");
	else await live.slothlet.reload();
	liveTouch();
	capture(kind === "module" ? live.holder : live, i);
}
await settle();
const current = new Set();
for (let ofIndex = 0, ofList = refs; ofIndex < ofList.length; ofIndex++) {
	if (ofList[ofIndex].round !== livenessRounds) continue;
	const target = ofList[ofIndex].ref.deref();
	if (target !== undefined) current.add(target);
}
const survivors = [];
for (let ofIndex = 0, ofList = refs; ofIndex < ofList.length; ofIndex++) {
	const held = ofList[ofIndex];
	if (held.round >= livenessRounds) continue;
	const target = held.ref.deref();
	if (target !== undefined && !current.has(target)) survivors.push(`${held.apiPath ?? "?"}@r${held.round}`);
}
await live.slothlet.shutdown();
await settle();

console.log(
	JSON.stringify({
		mode,
		kind,
		count,
		livenessRounds,
		samples: samples.map(([i, h]) => [i, Number(mb(h))]),
		slopeKB: Number(slopeKB.toFixed(2)),
		aliveOld: survivors.length,
		survivors: survivors.slice(-20)
	})
);
