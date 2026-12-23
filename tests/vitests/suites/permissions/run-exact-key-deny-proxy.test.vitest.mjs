/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-exact-key-deny-proxy.test.vitest.mjs
 *	@Date: 2026-12-22T00:00:00+00:00 (1797897600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T13:38:28+00:00 (1798033108)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The controls of the exact-deny rows: a function, a plain object, a class instance and an array under a
 * deny on their own path. A function is not data, so the deny covers only its path; data is covered beneath it, as
 * docs/PERMISSIONS.md holds an exact deny on data — the member and everything it holds, as a `path.**` rule would.
 * Asked outside a run, in a run with a tree of its own and in one without; the rows a run without a tree answers wrong
 * today are marked as failing until #1807 is fixed (#2048).
 *
 * Fixture: `api_tests/api_test_run_exact_key_deny_proxy`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_exact_key_deny_proxy");
const BASE = path.join(FIXTURE, "api");
const EXT = path.join(FIXTURE, "mods", "ext");

const CONFIGS = [];
for (const tree of [false, true]) {
	for (const [mode, runtime] of [
		["eager", "async"],
		["lazy", "async"],
		["eager", "live"],
		["lazy", "live"]
	]) {
		CONFIGS.push({ mode, runtime, tree });
	}
}

const DENIED = "PERMISSION_DENIED";
const ALLOWED_BELOW = { read: 1, list: ["k"], write: "ok", define: "ok" };
// A member the rules leave the reader nothing of is left out of a listing of its holder rather than refusing it, as an
// array element's holder is refused a listing of (its elements are gated one by one).
const REFUSED_BELOW = { read: DENIED, list: [], write: DENIED, define: DENIED };

/**
 * The members the rules are asked about, by the value the deny names. `target` is the path the deny names and `at` the
 * path below it the answers are taken at; `store` is how the member comes to hold the value (`run` stores it in the run
 * or on the instance, `build` is the fixture's own export). `outside` is the answer outside a run; `inside` is the
 * answer inside a run, with and without a tree of its own, the same the docs hold outside one. `data` marks the shapes
 * a run without a tree of its own answers wrong today (#1807).
 * @type {Object<string, {target: string, at: string, store: "run"|"build", make?: Function, data?: boolean, outside: object, inside: () => object}>}
 */
const SHAPES = {
	"a function, denied on the function's path": {
		target: "mod.box.p",
		at: "mod.box.p.obj",
		store: "run",
		make: () => ({ p: Object.assign(function () {}, { obj: { k: 1 } }) }),
		outside: ALLOWED_BELOW,
		inside: () => ALLOWED_BELOW
	},
	"a plain object, denied on its own path": {
		target: "mod.box.p",
		at: "mod.box.p.obj",
		store: "run",
		data: true,
		make: () => ({ p: { obj: { k: 1 } } }),
		outside: REFUSED_BELOW,
		inside: () => REFUSED_BELOW
	},
	"a class instance, denied on its own path": {
		target: "mod.box.p",
		at: "mod.box.p.obj",
		store: "run",
		data: true,
		make: () => ({
			p: new (class {
				constructor() {
					this.obj = { k: 1 };
				}
			})()
		}),
		outside: REFUSED_BELOW,
		inside: () => REFUSED_BELOW
	},
	"an array, denied on its own path": {
		target: "mod.box.p",
		at: "mod.box.p.0",
		store: "run",
		data: true,
		make: () => ({ p: [{ k: 1 }] }),
		outside: REFUSED_BELOW,
		inside: () => REFUSED_BELOW
	}
};

describe.each(CONFIGS)("a deny below a stored value — $mode / $runtime / tree $tree", ({ mode, runtime, tree }) => {
	let api = null;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with one deny for the caller `other`, and run a callback in a full run.
	 * @param {string} target - The target the deny is for.
	 * @param {Function} body - The callback, given the run's view.
	 * @returns {Promise<*>} The callback's answer.
	 */
	async function inRun(target, body) {
		const rules = [{ caller: "other.**", target, effect: "deny" }];
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			scope: { isolation: "full" },
			permissions: { mode: "on", policy: "allow", rules }
		});
		await api.other.read("mod.ready");
		return api.slothlet.context.run.self({}, async (view) => {
			if (tree) await api.slothlet.api.add("ext1", EXT);
			return body(view);
		});
	}

	/**
	 * What the caller `other` makes of a path held behind the stored value: a read, a listing, a write and a definition.
	 * Asked on an instance of its own, so the write and the definition find the member as it was stored.
	 * @param {object} reader - The api whose `other` is asked.
	 * @param {string} at - The path.
	 * @returns {Promise<object>} The answers by name.
	 */
	async function asked(reader, at) {
		return {
			read: await reader.other.read(`${at}.k`),
			list: await reader.other.list(at),
			write: await reader.other.write(`${at}.k`, 9),
			define: await reader.other.define(`${at}.q`, 9)
		};
	}

	/**
	 * What the caller `other` reads and lists at the path, asked without changing anything.
	 * @param {object} reader - The api, or the run's view, whose `other` is asked.
	 * @param {string} at - The path.
	 * @returns {Promise<object>} The read and the listing.
	 */
	async function peeked(reader, at) {
		return { read: await reader.other.read(`${at}.k`), list: await reader.other.list(at) };
	}

	/**
	 * Store the value the shape holds, in the run or on the instance.
	 * @param {object} holder - The run's view, or the api.
	 * @param {{store: string, make?: Function}} shape - The shape.
	 * @returns {void}
	 */
	function store(holder, shape) {
		if (shape.store === "run") holder.mod.box = shape.make();
	}

	/**
	 * The same setup, made by the host outside a run, under the same rule.
	 * @param {string} target - The target the deny is for.
	 * @param {{store: string, make?: Function}} shape - The shape.
	 * @param {string} at - The path asked about.
	 * @returns {Promise<Array>} The answers by name, and the read of the denied path itself.
	 */
	async function askedOutside(target, shape, at) {
		if (api !== null) await api.slothlet.shutdown();
		const rules = [{ caller: "other.**", target, effect: "deny" }];
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.other.read("mod.ready");
		store(api, shape);
		// The read of the denied path itself: a `path.**` rule does not name the path it ends at, so the read is of the
		// member the rule is about.
		return [await asked(api, at), await api.other.read(target.replace(/\.?\*\*$/, ""))];
	}

	describe.each(Object.entries(SHAPES))("%s", (_name, shape) => {
		it("answers the deny outside a run as the docs hold the value the rule names", async () => {
			const [outside, readSelf] = await askedOutside(shape.target, shape, shape.at);
			expect(outside).toEqual(shape.outside);
			// The read of the denied path itself stays traversal: the member is answered as an object of its own, holding
			// nothing the reader may read, as it is for a member of data the reader may not read.
			expect(readSelf).not.toBe(DENIED);
		});

		// A run without a tree of its own lets a denied reader through beneath data it stored today (#1807, fixed by
		// #2048): those rows are marked as failing until it merges.
		const runIt = !tree && shape.data ? it.fails : it;
		runIt("answers the deny in a run, with and without a tree of its own, as outside a run", async () => {
			const [nested, inside, changed] = await inRun(shape.target, async (view) => {
				store(view, shape);
				// A run opened inside the run holds the member the run stored, and answers as the run does; both asks
				// read and list only, so each sees the member as it was stored.
				const nestedAnswers = await api.slothlet.context.run.self({}, async (inner) => peeked(inner, shape.at));
				const answers = await peeked(view, shape.at);
				// The write and the definition beneath the member are asked once, on members of their own.
				const changedAnswers = { write: await view.other.write(`${shape.at}.rw`, 9), define: await view.other.define(`${shape.at}.rd`, 9) };
				return [nestedAnswers, answers, changedAnswers];
			});
			const expected = shape.inside();
			expect(inside).toEqual({ read: expected.read, list: expected.list });
			expect(nested).toEqual(inside);
			expect(changed).toEqual({ write: expected.write, define: expected.define });
		});
	});

	it("a deny on the member's own path does not cover a sibling of it in a run", async () => {
		const inside = await inRun("mod.box.p", async (view) => {
			view.mod.box = { p: { obj: { k: 1 } }, open: { k: 2 } };
			return [await view.other.read("mod.box.open.k"), await view.other.write("mod.box.open.k", 9)];
		});
		expect(inside).toEqual([2, "ok"]);
	});

	it("a deny on the member's own path does not cover a sibling of it outside a run", async () => {
		const rules = [{ caller: "other.**", target: "mod.box.p", effect: "deny" }];
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.other.read("mod.ready");
		api.mod.box = { p: { obj: { k: 1 } }, open: { k: 2 } };
		expect([await api.other.read("mod.box.open.k"), await api.other.write("mod.box.open.k", 9)]).toEqual([2, "ok"]);
	});
});
