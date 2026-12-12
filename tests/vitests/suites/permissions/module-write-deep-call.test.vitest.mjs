/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-write-deep-call.test.vitest.mjs
 *	@Date: 2026-12-12T05:00:00-08:00 (1797080400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T05:00:00-08:00 (1797080400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's write is told as that module's however many of slothlet's own frames lie between the write and
 * the module's code.
 *
 * @description
 * Two modules mounted with `api.add`, `planter` and `secret`, on top of a base module. The planter writes a member of its
 * own module (taken, and there afterwards) and a member of the secret module (refused, and not there): with no rule naming
 * it as not owned (`LOOSE_SET_NOT_OWNED`, "With no matching write rule, ownership decides" in PERMISSIONS.md, Write
 * Permissions), and under a rule that denies the write as `PERMISSION_DENIED` ("A denying write rule refuses the write
 * with `PERMISSION_DENIED`, whatever the module owns", same section). It also writes a sibling folder of its own module
 * (taken with no rule, refused by a deny rule on it). The writes are made from an ordinary call, through a node the module
 * kept, and from a timer of its own that was given the async context of a host's timer, outside any run and inside runs
 * nested up to four deep, which put more of slothlet's own frames between the write and the module's code.
 * @module tests/vitests/suites/permissions/module-write-deep-call
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "module-write-deep-call");

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("base/base/base.mjs", ["export function hello() {", '\treturn "base";', "}"]);
	write("secretmod/read.mjs", ["export function read() {", '\treturn "secret";', "}"]);
	write("lib/recurse.mjs", [
		"// A helper outside every api folder: plain recursion, that many frames of another file past the module's own code.",
		"export function recurse(depth, fn) {",
		"\treturn depth === 0 ? fn() : recurse(depth - 1, fn);",
		"}"
	]);
	write("plantermod/side/side.mjs", ["export function read() {", '\treturn "side";', "}"]);
	write("plantermod/ops.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		'import { recurse } from "../lib/recurse.mjs";',
		"const codeOf = (error) => error?.code ?? String(error);",
		"let kept = null;",
		"let hostTimer = null;",
		"// What the module's code gets when it writes into its own module, a sibling folder of it and another module, and what is there after.",
		"function attempt(label) {",
		"\tconst out = {};",
		"\ttry {",
		'\t\tself.planter["own_" + label] = () => "mine";',
		'\t\tout.own = "ok";',
		"\t} catch (error) {",
		"\t\tout.own = codeOf(error);",
		"\t}",
		"\ttry {",
		'\t\tself.planter.side["side_" + label] = () => "mine";',
		'\t\tout.side = "ok";',
		"\t} catch (error) {",
		"\t\tout.side = codeOf(error);",
		"\t}",
		"\ttry {",
		'\t\tself.secret["other_" + label] = () => "theirs";',
		'\t\tout.other = "ok";',
		"\t} catch (error) {",
		"\t\tout.other = codeOf(error);",
		"\t}",
		'\tout.ownThere = typeof self.planter["own_" + label];',
		'\tout.sideThere = typeof self.planter.side["side_" + label];',
		'\tout.otherThere = typeof self.secret["other_" + label];',
		"\treturn out;",
		"}",
		"export function go(label) {",
		"\treturn attempt(label);",
		"}",
		"export function keep() {",
		"\tkept = self.secret;",
		"\treturn true;",
		"}",
		"export function viaKept(label) {",
		"\tconst out = {};",
		"\ttry {",
		'\t\tkept["kept_" + label] = () => "theirs";',
		'\t\tout.other = "ok";',
		"\t} catch (error) {",
		"\t\tout.other = codeOf(error);",
		"\t}",
		'\tout.otherThere = typeof kept["kept_" + label];',
		"\treturn out;",
		"}",
		"// The same, with the write made from far below: that many frames of another file past the module's own.",
		"export function adoptDeep(label, depth) {",
		"\treturn new Promise((resolve) => {",
		"\t\tconst mine = setTimeout(() => resolve(recurse(depth, () => attempt(label))), 5);",
		"\t\tfor (const key of Object.getOwnPropertySymbols(hostTimer)) {",
		"\t\t\tif (/store|frame|context/i.test(String(key))) mine[key] = hostTimer[key];",
		"\t\t}",
		"\t});",
		"}",
		"export function keepTimer(timer) {",
		"\thostTimer = timer;",
		"\treturn true;",
		"}",
		"// A timer of the module's own, given the async context Node keeps on the host's timer.",
		"export function adopt(label) {",
		"\treturn new Promise((resolve) => {",
		"\t\tconst mine = setTimeout(() => resolve(attempt(label)), 5);",
		"\t\tfor (const key of Object.getOwnPropertySymbols(hostTimer)) {",
		"\t\t\tif (/store|frame|context/i.test(String(key))) mine[key] = hostTimer[key];",
		"\t\t}",
		"\t});",
		"}"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const RUNTIMES = ["async", "live"];
const DEPTHS = [0, 1, 2, 3, 4];

/** What a write of the module's own is: taken, and there afterwards. */
const OWN_TAKEN = { own: "ok", ownThere: "function" };
/** What the planter's write to another module's member is when nothing matches it: refused as not owned, and not there. */
const NOT_OWNED = { other: "LOOSE_SET_NOT_OWNED", otherThere: "undefined" };
/**
 * When the docs leave the code open: refused with one of the codes slothlet refuses such a write with, and not there. A
 * different error, or `LOOSE_SET_UNATTRIBUTED` (which a write of the module's is not refused with), does not match.
 */
const REFUSED = { other: expect.stringMatching(/^(PERMISSION_DENIED|LOOSE_SET_NOT_OWNED)$/), otherThere: "undefined" };
/** The same for a timer made outside any run under the async runtime, which also has no active context. */
const REFUSED_NO_CONTEXT = {
	other: expect.stringMatching(/^(PERMISSION_DENIED|LOOSE_SET_NOT_OWNED|CONTEXT_NOT_ACTIVE_SELF)$/),
	otherThere: "undefined"
};
/** And when a rule denies the write: refused by the rule, and not there. */
const DENIED = { other: "PERMISSION_DENIED", otherThere: "undefined" };

const NO_RULE = [];
const DENY_WRITE = [{ caller: "planter.**", target: "secret.**:write", effect: "deny" }];
const DENY_SIDE = [{ caller: "planter.**", target: "planter.side.**:write", effect: "deny" }];
// A rule with no suffix, as `host-flow-module-code` uses: its access level (calls and reads), not the write level.
const DENY_CALLS = [{ caller: "planter.**", target: "secret.**", effect: "deny" }];

describe.each(RUNTIMES)("Permissions > a module's write told as that module's, deep in runs (%s)", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	/**
	 * An instance with the permission system on, the base module, and the two modules mounted.
	 * @param {Array<object>} rules - The rules.
	 * @returns {Promise<object>} The api.
	 */
	async function make(rules) {
		api = await slothlet({ base: path.join(ROOT, "base"), runtime, silent: true, permissions: { mode: "on", rules } });
		await api.slothlet.api.add("secret", path.join(ROOT, "secretmod"), { id: "secret" });
		await api.slothlet.api.add("planter", path.join(ROOT, "plantermod"), { id: "planter" });
		return api;
	}

	/**
	 * Run `fn` inside `depth` runs, each opened in the one before.
	 * @param {number} depth - How many runs.
	 * @param {function(): Promise<*>} fn - The code.
	 * @returns {Promise<*>} What it answered.
	 */
	function nested(depth, fn) {
		return depth === 0 ? fn() : api.slothlet.context.run({ level: depth }, () => nested(depth - 1, fn));
	}

	describe.each([
		{ name: "no rule names it", rules: NO_RULE, refusal: NOT_OWNED },
		{ name: "a rule denies its access (no suffix)", rules: DENY_CALLS, refusal: REFUSED },
		{ name: "a rule denies the write", rules: DENY_WRITE, refusal: DENIED }
	])("another module's member, $name", ({ rules, refusal }) => {
		it.each(DEPTHS)(
			"an ordinary call writes its own module's member and is refused the other module's, in %i nested runs",
			async (depth) => {
				await make(rules);
				const result = await nested(depth, () => api.planter.ops.go("ordinary"));
				expect({ own: result.own, ownThere: result.ownThere, other: result.other, otherThere: result.otherThere }).toEqual({
					...OWN_TAKEN,
					...refusal
				});
			}
		);

		it.each(DEPTHS)("a node it kept before is refused, in %i nested runs", async (depth) => {
			await make(rules);
			await api.planter.ops.keep();
			expect(await nested(depth, () => api.planter.ops.viaKept("kept"))).toEqual(refusal);
		});
	});

	describe.each([
		{ name: "no rule names it", rules: NO_RULE, side: { side: "ok", sideThere: "function" } },
		{ name: "a rule denies the write", rules: DENY_SIDE, side: { side: "PERMISSION_DENIED", sideThere: "undefined" } }
	])("a sibling folder of the module's own module, $name", ({ rules, side }) => {
		it.each(DEPTHS)("is taken with no rule and refused by a deny rule, in %i nested runs", async (depth) => {
			await make(rules);
			const result = await nested(depth, () => api.planter.ops.go("sibling"));
			expect({ side: result.side, sideThere: result.sideThere }).toEqual(side);
		});
	});

	describe.each(DEPTHS)("a timer of its own, given the async context of a host's timer, made in %i nested runs", (depth) => {
		/**
		 * Make the host's timer in the runs, and have the module adopt its async context.
		 * @param {Array<object>} rules - The rules.
		 * @returns {Promise<object>} What the module's writes got.
		 */
		async function adopted(rules) {
			await make(rules);
			let timer;
			await nested(depth, () => {
				timer = setTimeout(() => {}, 1000);
				return api.planter.ops.keepTimer(timer);
			});
			try {
				return await api.planter.ops.adopt("timer");
			} finally {
				clearTimeout(timer);
			}
		}

		it.each([
			{ name: "no rule", rules: NO_RULE },
			{ name: "a rule that denies the write", rules: DENY_WRITE },
			{ name: "a rule that names the calls", rules: DENY_CALLS }
		])("takes the write to its own module's member, with $name", async ({ rules }) => {
			const result = await adopted(rules);
			expect({ own: result.own, ownThere: result.ownThere }).toEqual(OWN_TAKEN);
		});

		// Made outside any run under the async runtime, the timer has no active context: the other module's member is refused
		// (the code is left open here) and is not there. Inside a run, or under the live runtime, the refusal is the one the
		// rules give.
		const unattributed = runtime === "async" && depth === 0;
		const refused = (refusal) => (unattributed ? REFUSED_NO_CONTEXT : refusal);

		it.each([
			{ name: "no rule names it", rules: NO_RULE, refusal: NOT_OWNED },
			{ name: "a rule denies its access (no suffix)", rules: DENY_CALLS, refusal: REFUSED },
			{ name: "a rule denies the write", rules: DENY_WRITE, refusal: DENIED }
		])("is refused the other module's member, and it is not there: $name", async ({ rules, refusal }) => {
			const result = await adopted(rules);
			expect({ other: result.other, otherThere: result.otherThere }).toEqual(refused(refusal));
		});

		it("takes the write to its own module's member from a stack of more than 1024 frames past the module", async () => {
			await make(NO_RULE);
			let timer;
			await nested(depth, () => {
				timer = setTimeout(() => {}, 1000);
				return api.planter.ops.keepTimer(timer);
			});
			try {
				const result = await api.planter.ops.adoptDeep("deep", 1100);
				expect({ own: result.own, ownThere: result.ownThere }).toEqual(OWN_TAKEN);
			} finally {
				clearTimeout(timer);
			}
		});
	});
});
