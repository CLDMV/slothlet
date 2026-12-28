/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1937_reload_generations/lib/generation.child.mjs
 *	@Date: 2026-12-21T18:45:48-08:00 (1797907548)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T21:22:20-08:00 (1797916940)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Child of the reload-lazy-generations suite: what a forced collection, a held reference or the file
 * index says about the generations a reload replaces (#1937).
 *
 * @description
 * Argument: `{ mode, runtime, target, reloads, task, drop }`. Run with `--conditions=slothlet-dev --expose-gc`. Builds the
 * instance over a fixture written under the repo's `tmp/` — `ns/m.mjs` holding object members with nested objects and
 * a method that reads `self`, a class instance with a self-reference, a function that hands out a closure reading
 * `self`, one that arms a timer-driven closure reading `self` (for the permission row, both make one read the rules
 * allow and one they deny). Every task reloads the file (or its folder) `reloads` times, each round followed
 * by one call through the reloaded path, and reports one result line:
 *
 * - `collect` — weak references to the first generation's object member, its nested member, the class instance and
 *   the function member, taken while they are the live members; after the reloads and a forced collection each is
 *   gone, unless something still holds the generation.
 * - `calls` — a weak reference, after each round's call, to the member the call went through; after a forced
 *   collection every one but the last call's is gone (a settled call keeps no call before it).
 * - `held` — a member, a closure and a timer the first generation handed out are held; after the reloads each
 *   answers what the live tree answers, `self` included (keep-gone, #726). With `drop`, a member whose name the
 *   rewritten file no longer exports is held too, and its answer is reported beside the others.
 * - `index` — the file index's entry count at the file, read after the touch and after every round; the largest
 *   growth past the first round's count is what bounds the index.
 * - `perms` — permissions on, a rule denying `ns.other`: the closure the first generation handed out, and a timer
 *   it armed before the reloads, each make an allowed and a denied read after them, and the child reports the outcomes.
 * @module api_test_1937_reload_generations/lib/generation.child
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { leafFileRegistryCount } from "#handlers/frame-placement";

const RESULT_MARK = "@@RELOAD-GENERATIONS-RESULT@@";
const input = JSON.parse(process.argv[2] ?? "{}");
const { mode, runtime, target, reloads, task, drop } = input;

const TMP = path.resolve("tmp", "api_test_1937_reload_generations", `${mode}-${runtime}-${target}-${task}`);
const BASE = path.join(TMP, "api");
const FILE = path.join(BASE, "ns", "m.mjs");

/**
 * What an answer gave, as a string, or why it could not be made.
 * @param {Function} call - The call.
 * @returns {string} The answer.
 */
function answerOf(call) {
	try {
		return String(call());
	} catch (error) {
		return "threw: " + ((error && error.code) || (error && error.name) || "error");
	}
}

/**
 * The fixture's source. The object members carry a nested object and (on the two the rows call through) a method
 * reading `self`, so a generation's tree is more than one level deep and a call through it crosses `self`.
 * @param {{withProbe: boolean, withGone: boolean}} options - Which optional members the fixture carries.
 * @returns {string} The source.
 */
function fixtureSource({ withProbe, withGone }) {
	const members = [];
	for (let i = 3; i <= 59; i++) members.push(`export const o${i} = { v: ${i}, inner: { w: ${i}${i} } };`);
	return (
		[
			`import { self } from "@cldmv/slothlet/runtime";`,
			`export const o1 = { v: 1, inner: { w: 11 }, f() { return self.ns.m.o1.v; } };`,
			`export const o2 = { v: 2, inner: { w: 22 }, f() { return self.ns.m.o2.v; } };`,
			...members,
			`export class K { constructor() { this.me = this; } }`,
			`export const k = new K();`,
			`export function f() { return self.ns.m.o1.v; }`,
			withProbe ? null : `export function hand() { return () => self.ns.m.o2.v; }`,
			withProbe ? null : `export function arm() {`,
			withProbe ? null : `\treturn new Promise((resolve) => {`,
			withProbe ? null : `\t\tsetTimeout(async () => {`,
			withProbe
				? null
				: `\t\t\ttry { await self.ns.m; resolve(self.ns.m.o3.v); } catch (error) { resolve("threw: " + ((error && error.code) || (error && error.name) || "error")); }`,
			withProbe ? null : `\t\t}, 10);`,
			withProbe ? null : `\t});`,
			withProbe ? null : `}`,
			withGone ? `export const gone = { g: 60 };` : null,
			withProbe
				? [
						// The permission row's own `hand` and `arm`: the closure and the armed timer make one read the
						// rules allow and one they deny. The timer waits on a gate the child opens after the reloads, so
						// it runs the first generation's code once the instance holds a later one.
						`function reads() {`,
						`\tconst out = {};`,
						`\ttry { out.allowed = self.ns.m.o1.v; } catch (error) { out.allowed = "denied:" + ((error && error.code) || (error && error.name) || "error"); }`,
						`\ttry { out.denied = self.ns.other.secret; } catch (error) { out.denied = "denied:" + ((error && error.code) || (error && error.name) || "error"); }`,
						`\treturn out;`,
						`}`,
						`export function hand() { return reads; }`,
						`export function arm() {`,
						`\treturn new Promise((resolve) => {`,
						`\t\tsetTimeout(async () => {`,
						`\t\t\tawait globalThis.__gate1937;`,
						`\t\t\tresolve(reads());`,
						`\t\t}, 10);`,
						`\t});`,
						`}`
					].join("\n")
				: null
		]
			.filter((line) => line !== null)
			.join("\n") + "\n"
	);
}

try {
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	writeFileSync(FILE, fixtureSource({ withProbe: task === "perms", withGone: task === "held" && drop === true }));
	if (task === "perms") writeFileSync(path.join(BASE, "ns", "other.mjs"), "export const secret = 42;\n");

	const config = { base: BASE, mode, runtime, silent: true };
	if (task === "perms") config.permissions = { policy: "allow", rules: [{ caller: "ns.**", target: "ns.other.**", effect: "deny" }] };
	const api = await slothlet(config);

	const sloth = resolveWrapper(api.ns).____slothlet;
	const file = FILE;
	const reloadPath = target === "folder" ? "ns" : "ns.m";
	// One call through the reloaded path: on the member the rounds call, which reads `self` on the way.
	const access = () => api.ns.m.o1.f();

	// The touch: the file's first generation, whose members the capture rows take their references from.
	await api.ns.m;

	const firstCount = leafFileRegistryCount(sloth, file);
	const counts = [firstCount];
	const callRefs = [];
	let collected = null;
	let held = null;

	if (task === "collect") {
		// The first generation's members, while they are the live ones: the object member, its nested member, the
		// class instance and the function member.
		collected = [api.ns.m.o1, api.ns.m.o1.inner, api.ns.m.k, api.ns.m.f].map((member) => new WeakRef(resolveWrapper(member)));
	} else if (task === "held") {
		// What a consumer holds from the first generation: the member, the closure and the armed timer — and, with
		// `drop`, a member whose name the rewritten file no longer exports, held before the rewrite.
		held = { member: api.ns.m.o2, closure: api.ns.m.hand(), timer: api.ns.m.arm() };
		if (drop === true) {
			held.gone = api.ns.m.gone;
			writeFileSync(FILE, fixtureSource({ withProbe: false, withGone: false }));
		}
	} else if (task === "perms") {
		// The closure the first generation handed out and a timer it armed, both held before the reloads and run after
		// them. The timer's callback waits for the gate, so it runs once the reloads are done.
		let openGate;
		globalThis.__gate1937 = new Promise((resolve) => (openGate = resolve));
		held = { closure: api.ns.m.hand(), timer: api.ns.m.arm(), openGate };
	}

	for (let round = 1; round <= reloads; round++) {
		await api.slothlet.api.reload(reloadPath);
		await access();
		if (task === "calls") callRefs.push(new WeakRef(resolveWrapper(api.ns.m.o1)));
		if (task === "index") counts.push(leafFileRegistryCount(sloth, file));
	}

	// The finalizer and weak-cell jobs a collection schedules get a macrotask to run in, then the collection is
	// forced, twice, the way the release rows read it.
	await new Promise((resolve) => setImmediate(resolve));
	globalThis.gc();
	globalThis.gc();
	await new Promise((resolve) => setImmediate(resolve));
	globalThis.gc();

	const result = { firstCount, counts, indexExcess: Math.max(...counts) - firstCount };
	if (task === "collect") {
		result.cleared = collected.map((ref) => ref.deref() === undefined);
	} else if (task === "calls") {
		result.cleared = callRefs.map((ref) => ref.deref() === undefined);
	} else if (task === "held") {
		// What a held reference answers is reported as it answers, a refusal included: a reference held far
		// enough back can be refused where a live one answers, and the child must say which rather than die.
		result.heldMember = answerOf(() => held.member.v);
		result.heldClosure = answerOf(held.closure);
		result.timerAnswer = String(await held.timer);
		result.liveO2 = answerOf(() => api.ns.m.o2.v);
		result.liveO3 = answerOf(() => api.ns.m.o3.v);
		if (drop === true) result.heldGone = answerOf(() => held.gone.v);
	} else if (task === "perms") {
		// The closure and the timer the first generation handed out, run after the reloads: their reads are
		// attributed to the code they run in, and the rules answer them.
		const outcomes = held.closure();
		held.openGate();
		const timed = await held.timer;
		result.allowed = outcomes.allowed;
		result.denied = outcomes.denied;
		result.timerAllowed = timed.allowed;
		result.timerDenied = timed.denied;
	}

	process.stdout.write(`\n${RESULT_MARK}${JSON.stringify(result)}\n`, () => process.exit(0));
} finally {
	rmSync(TMP, { recursive: true, force: true });
}
