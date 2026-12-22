/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/reload-lazy-generations.test.vitest.mjs
 *	@Date: 2026-12-21T18:45:48-08:00 (1797907548)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T21:30:07-08:00 (1797917407)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A lazy reload builds no generation it discards, and a generation nobody holds is released (#1937).
 *
 * @description
 * Fixture (written at run time): `ns/m.mjs` exporting 60 object members and one function, with a top-level counter of
 * its own evaluations. Two questions, one per part of #1937:
 *
 * - A reload of the file (or of its folder) in lazy mode must not read the node it is about to reset: listing an
 *   un-materialized lazy node's keys starts its load, and the reset throws what it builds away. So a lazy reload
 *   imports the file once — at the consumer's own read — and never again; the eager rows pin eager's own contract of
 *   re-importing on every rebuild.
 * - The generations a reload replaces must not outlive it: a forced GC in a forked child (`--expose-gc`) collects
 *   the first generation's members once nobody holds them, every call a round made through an unloaded stand-in
 *   keeps no call before it, and the file's index entry count stays bounded across repeated reloads. What a
 *   consumer holds keeps answering with the permission system off (keep-gone, #726), and code an old generation
 *   handed out — a closure, and a timer it armed — is allowed and denied by the rules after the reloads (guards).
 *
 * The forked child reports one result line; the rows assert on it, never on a time.
 * @module tests/vitests/suites/api-manager/reload-lazy-generations
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../../..");
const CHILD = path.join(ROOT, "api_tests", "api_test_1937_reload_generations", "lib", "generation.child.mjs");
const TMP = path.join(ROOT, "tmp", "reload-lazy-generations");
const BASE = path.join(TMP, "api");

beforeAll(() => {
	rmSync(TMP, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "ns"), { recursive: true });
	const members = [];
	for (let i = 0; i < 60; i++) {
		members.push(`export const obj${i} = { a: ${i}, b: "x${i}", c: [1, 2, 3], d: { e: ${i} } };`);
	}
	writeFileSync(
		path.join(BASE, "ns", "m.mjs"),
		[
			`import { self } from "@cldmv/slothlet/runtime";`,
			`globalThis.__ns1937Imports = (globalThis.__ns1937Imports ?? 0) + 1;`,
			...members,
			`export function who() {`,
			`\treturn typeof self.slothlet === "object" ? "self-ok" : "self-no";`,
			`}`
		].join("\n") + "\n"
	);
});

afterAll(() => {
	rmSync(TMP, { recursive: true, force: true });
});

/** How many times the fixture's module has been evaluated in this process. @returns {number} The count. */
function importsOf() {
	return globalThis.__ns1937Imports ?? 0;
}

/** Forget the evaluations before the row that asks about them. @returns {void} */
function forgetImports() {
	globalThis.__ns1937Imports = 0;
}

const RUNTIMES = ["async", "live"];

describe.each(RUNTIMES)("a lazy reload imports the file once > $runtime", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("reloading the file's path imports its file once", async () => {
		forgetImports();
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.ns.m;
		const before = importsOf();
		for (let round = 0; round < 10; round++) {
			await api.slothlet.api.reload("ns.m");
		}
		// The one import is the touch: a reload of the path imports the file no more than that.
		expect(importsOf() - before, "imports of ns/m.mjs across 10 reloads").toBe(0);
	});

	it("reloading the file's folder imports its file once", async () => {
		forgetImports();
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.ns.m;
		const before = importsOf();
		for (let round = 0; round < 10; round++) {
			await api.slothlet.api.reload("ns");
		}
		expect(importsOf() - before, "imports of ns/m.mjs across 10 reloads of the folder").toBe(0);
	});

	it("a write made before the reloads survives them", async () => {
		forgetImports();
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		await api.ns.m;
		api.ns.m.planted = "x";
		for (let round = 0; round < 5; round++) {
			await api.slothlet.api.reload("ns.m");
		}
		await api.ns.m;
		expect(api.ns.m.planted).toBe("x");
	});
});

describe.each(RUNTIMES)("an eager reload re-imports the file, as it always has > $runtime", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("rebuilding imports the file once per reload", async () => {
		forgetImports();
		api = await slothlet({ base: BASE, mode: "eager", runtime, silent: true });
		const before = importsOf();
		for (let round = 0; round < 3; round++) {
			await api.slothlet.api.reload("ns.m");
		}
		expect(importsOf() - before, "imports of ns/m.mjs across 3 eager rebuilds").toBe(3);
	});
});

// ── the discarded generations: what a forced collection, a held reference or the file index says, in a forked child ──

const RESULT_MARK = "@@RELOAD-GENERATIONS-RESULT@@";

// The permission row's two reads: the rule denies `ns.other` to the module, and the closure and the timer the first
// generation handed out are answered 1 and PERMISSION_DENIED, in every mode, runtime and reload target. The row is
// a guard: it pins these outcomes so a reload cannot change what code an old generation handed out is allowed and
// denied.
const PERMS_ALLOWED = 1;
const PERMS_DENIED = "denied:PERMISSION_DENIED";

// What a member whose name the fresh file drops answers when someone holds it: its reads answer undefined in every
// mode, runtime and reload target — nothing is refused with the permission system off (#726) — and a reload must
// not change that. The row is a guard over that answer.
const HELD_GONE_ANSWER = "undefined";

// The children a row started that have not closed yet; each row ends with none of them left running.
const liveChildren = new Set();

afterEach(() => {
	for (const child of liveChildren) child.kill("SIGKILL");
	liveChildren.clear();
});

/**
 * Run the child fixture once and parse its result line. A child still running when its row ends (the row timed out)
 * is killed by the suite's `afterEach`.
 * @param {object} input - `{ mode, runtime, target, reloads, task, drop }`.
 * @returns {Promise<{result: object|null, status: number|null, stdout: string, stderr: string}>} The outcome.
 */
function runChild(input) {
	return new Promise((resolve, reject) => {
		const child = spawn(process.execPath, ["--conditions=slothlet-dev", "--expose-gc", CHILD, JSON.stringify(input)], {
			cwd: ROOT,
			env: { ...process.env, NODE_OPTIONS: "" }
		});
		liveChildren.add(child);
		let stdout = "";
		let stderr = "";
		child.stdout.on("data", (chunk) => (stdout += chunk));
		child.stderr.on("data", (chunk) => (stderr += chunk));
		child.on("error", reject);
		child.on("close", (status) => {
			liveChildren.delete(child);
			const line = stdout.split("\n").find((entry) => entry.startsWith(RESULT_MARK));
			let result;
			try {
				result = line ? JSON.parse(line.slice(RESULT_MARK.length)) : null;
			} catch {
				result = null;
			}
			resolve({ result, status, stdout, stderr });
		});
	});
}

/** The lazy configurations a discarded generation exists under. @returns {Array<{mode: string, runtime: string, target: string}>} The configs. */
function lazyConfigs() {
	return RUNTIMES.flatMap((runtime) => ["file", "folder"].map((target) => ({ mode: "lazy", runtime, target })));
}

/** Every mode, runtime and reload target the suite covers. @returns {Array<{mode: string, runtime: string, target: string}>} The configs. */
function allConfigs() {
	return ["eager", "lazy"].flatMap((mode) =>
		RUNTIMES.flatMap((runtime) => ["file", "folder"].map((target) => ({ mode, runtime, target })))
	);
}

/** Run the child and hand back its result, failing with the child's own output when it produced none.
 * @param {object} input - The child's arguments.
 * @param {string} what - What the row asked the child, for the failure message.
 * @returns {Promise<object>} The child's result.
 */
async function childResult(input, what) {
	const { result, status, stderr } = await runChild(input);
	if (!result) throw new Error(`child produced no result for ${what} (status ${status}):\n${stderr.slice(-4000)}`);
	return result;
}

describe("a generation nobody holds is collected (#1937)", () => {
	it.each(lazyConfigs())(
		"the first generation's members are gone after the reloads, $mode / $runtime / $target",
		async ({ mode, runtime, target }) => {
			const result = await childResult({ mode, runtime, target, reloads: 5, task: "collect" }, "the first generation's members");
			expect(result.cleared, `first generation's members (${mode}/${runtime}/${target})`).toEqual([true, true, true, true]);
		}
	);
});

describe("calls through unloaded stand-ins don't keep their nodes (#1937)", () => {
	it.each(lazyConfigs())(
		"every call's member but the last call's is gone, $mode / $runtime / $target",
		async ({ mode, runtime, target }) => {
			const result = await childResult({ mode, runtime, target, reloads: 5, task: "calls" }, "the calls' members");
			expect(result.cleared.slice(0, -1), `the calls before the last (${mode}/${runtime}/${target})`).toEqual([true, true, true, true]);
			expect(result.cleared[result.cleared.length - 1], `the last call's member is the live one (${mode}/${runtime}/${target})`).toBe(
				false
			);
		}
	);
});

describe("a held old node still answers, self included (keep-gone guard, #726)", () => {
	it.each(allConfigs())(
		"what the first generation handed out answers what the live tree answers, $mode / $runtime / $target",
		async ({ mode, runtime, target }) => {
			const result = await childResult({ mode, runtime, target, reloads: 5, task: "held" }, "the held answers");
			expect(result.heldMember, `held member (${mode}/${runtime}/${target})`).toBe("2");
			expect(result.heldClosure, `held closure (${mode}/${runtime}/${target})`).toBe("2");
			expect(result.timerAnswer, `armed timer (${mode}/${runtime}/${target})`).toBe("3");
			expect(result.liveO2, `live member (${mode}/${runtime}/${target})`).toBe("2");
			expect(result.liveO3, `live member (${mode}/${runtime}/${target})`).toBe("3");
		}
	);
});

describe("a held member the fresh file drops keeps answering undefined (keep-gone guard, #726)", () => {
	it.each(allConfigs())("the removed member answers undefined, $mode / $runtime / $target", async ({ mode, runtime, target }) => {
		const result = await childResult({ mode, runtime, target, reloads: 5, task: "held", drop: true }, "the removed member's answer");
		expect(result.heldGone, `removed member (${mode}/${runtime}/${target})`).toBe(HELD_GONE_ANSWER);
	});
});

// Enough rounds that a reload which leaves an entry behind each time grows the index well past the bound, few enough
// that every row finishes inside the runner's timeout and fails on its assertion when it doesn't hold.
const INDEX_RELOADS = 20;

describe("the file's index stays bounded across repeated reloads (#1937)", () => {
	it.each(allConfigs())(
		"the entry count at the file returns to its first-round bound, $mode / $runtime / $target",
		async ({ mode, runtime, target }) => {
			const result = await childResult({ mode, runtime, target, reloads: INDEX_RELOADS, task: "index" }, "the index count");
			expect(result.indexExcess, `index growth past the first round's count (${mode}/${runtime}/${target})`).toBeLessThanOrEqual(2);
		}
	);
});

describe("code an old generation handed out, with permissions on (guard)", () => {
	it.each(allConfigs())(
		"the closure and the timer the first generation handed out are allowed and denied by the rules, $mode / $runtime / $target",
		async ({ mode, runtime, target }) => {
			const result = await childResult({ mode, runtime, target, reloads: 3, task: "perms" }, "the permission outcomes");
			expect(result.allowed, `allowed read (${mode}/${runtime}/${target})`).toBe(PERMS_ALLOWED);
			expect(result.denied, `denied read (${mode}/${runtime}/${target})`).toBe(PERMS_DENIED);
			expect(result.timerAllowed, `armed timer's allowed read (${mode}/${runtime}/${target})`).toBe(PERMS_ALLOWED);
			expect(result.timerDenied, `armed timer's denied read (${mode}/${runtime}/${target})`).toBe(PERMS_DENIED);
		}
	);
});
