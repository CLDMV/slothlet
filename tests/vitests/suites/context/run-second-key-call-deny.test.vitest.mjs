/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-second-key-call-deny.test.vitest.mjs
 *	@Date: 2026-12-27T15:33:05-08:00 (1798414385)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:33:05-08:00 (1798414385)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that changes and reads what the run holds under a key, through `self`, as the rules allow it.

/**
 * @fileoverview A function or a class held at a second key is called and constructed by the call rules on the key as
 * well as those on its own path, and a method of an object held there is called as outside a run.
 *
 * Fixtures: `api_tests/api_test_run_second_key`.
 * @module tests/vitests/suites/context/run-second-key-call-deny
 */

import path from "node:path";
import { describe, it, expect, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_second_key/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const DENIED = [["x:call"], ["x.**:call"], ["x:call", "x.**:call"]];

// The leaf stored under the key, and the way it is called (see `caller.call`).
const CALLS = [
	["fn", "call"],
	["Klass", "new"],
	["fn", "member"],
	["fn", "method"],
	["fn", "apply method"],
	["fn", "Reflect.apply"],
	["fn", "bound"],
	["fn", "tagged"],
	["fn", "kept"],
	["fn", "deeper"],
	["Klass", "static"],
	["fn", "kept member"],
	["fn", "member call"],
	["fn", "member apply"],
	["fn", "member bind"]
];

const MADE = [
	["plain", "plain method", "hello"],
	["instance", "instance method", "klass"],
	["plain", "getter", "got"]
];

// Where the key is stored and where the call is made.
const WHERE = {
	"in a run": (api, store, make) => api.slothlet.context.run.self({}, async (v) => (store(v), await make(v))),
	"in a nested run": (api, store, make) =>
		api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, async (v) => (store(v), await make(v)))),
	"stored by the run above": (api, store, make) =>
		api.slothlet.context.run.self({}, async (v) => (store(v), await api.slothlet.context.run.self({}, make)))
};

describe.each(CONFIGS)("a call through a second key ($mode, $runtime)", (config) => {
	const booted = new Map();

	afterAll(async () => {
		for (const api of booted.values()) await (await api).slothlet.shutdown();
	});

	const start = async (rules) => {
		const api = await slothlet({
			base: BASE,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules }
		});
		await api.callee.ready();
		return api;
	};

	// One instance for every row with the same rules: what a row stores in a run stays in the run, and a call changes
	// nothing. A call outside a run is made with the key already stored, one instance for each leaf.
	const boot = (denied, leaf) => {
		const name = `${denied.join()}|${leaf ?? ""}`;
		if (!booted.has(name))
			booted.set(
				name,
				start(denied.map((target) => ({ caller: "caller.**", target, effect: "deny" }))).then((api) => {
					if (leaf !== undefined) api.x = api.callee[leaf];
					return api;
				})
			);
		return booted.get(name);
	};

	const make = (leaf, how) => async (v) => {
		try {
			return await v.caller.call(how, "x");
		} catch (error) {
			return error.code ?? error.message;
		}
	};

	const outsideAnswer = async (denied, leaf, how) => {
		return make(leaf, how)(await boot(denied, leaf));
	};

	const runAnswer = async (where, denied, leaf, how) => {
		const api = await boot(denied);
		return WHERE[where](api, (v) => void (v.x = v.callee[leaf]), make(leaf, how));
	};

	describe.each(Object.keys(WHERE))("%s", (where) => {
		describe.each(DENIED.map((denied) => [denied.join(" and "), denied]))("with %s denied", (_name, denied) => {
			it.each(CALLS)("answers %s, %s, as outside a run", async (leaf, how) => {
				const expected = await outsideAnswer(denied, leaf, how);
				// A deeper member is a path below the key, which a deny on the key's exact path does not cover.
				expect(expected).toBe(how === "deeper" && !denied.includes("x.**:call") ? 3 : "PERMISSION_DENIED");
				expect(await runAnswer(where, denied, leaf, how)).toBe(expected);
			});

			it.each(MADE)("makes the %s call, %s", async (leaf, how, answer) => {
				expect(await runAnswer(where, denied, leaf, how)).toBe(answer);
				expect(await outsideAnswer(denied, leaf, how)).toBe(answer);
			});
		});

		// A rule on a path below the key refuses a member by its own path and by the path of what it is read from.
		it.each([
			["x.sub:call", "member", "PERMISSION_DENIED"],
			["x.sub:call", "deeper", "PERMISSION_DENIED"],
			["x.sub:call", "kept member", "PERMISSION_DENIED"],
			["x.sub.**:call", "member", "PERMISSION_DENIED"],
			["x.sub.**:call", "deeper", "PERMISSION_DENIED"],
			["x.sub.deep:call", "member", 2],
			["x.sub.deep:call", "deeper", "PERMISSION_DENIED"],
			["x.make:call", "static", "made"]
		])("with %s denied answers %s as outside a run", async (target, how, answer) => {
			const leaf = how === "static" ? "Klass" : "fn";
			expect(await outsideAnswer([target], leaf, how)).toBe(answer);
			expect(await runAnswer(where, [target], leaf, how)).toBe(answer);
		});

		it.each([
			["no rule", []],
			["a deny on another key", ["y:call", "y.**:call"]]
		])("makes every call with %s", async (_name, denied) => {
			for (const [leaf, how] of CALLS) {
				const expected = await outsideAnswer(denied, leaf, how);
				expect(expected, how).not.toBe("PERMISSION_DENIED");
				expect(await runAnswer(where, denied, leaf, how), how).toBe(expected);
			}
		});

		it("hands a member out as one value at the key", async () => {
			const api = await boot([]);
			const got = await WHERE[where](api, (v) => void (v.x = v.callee.fn), make("fn", "identity"));
			// Two keys hand out their own member of one function.
			expect(got).toBe("true,false");
		});

		// A rule on the key waiting for a principal that has not resolved holds the call until it has, as outside a run.
		it.each([
			["refuses", undefined, "PERMISSION_DENIED"],
			["makes", (_context, { principals }) => principals.roles.open === false, 1]
		])("%s a call whose rule on the key waits for a principal", async (_name, condition, answer) => {
			const got = [];
			for (const inRun of [false, true]) {
				// An instance of its own: the principal has to be unresolved.
				const api = await start([{ caller: "caller.**", target: "x:call", effect: "deny", requires: ["roles"], condition }]);
				api.slothlet.permissions.principal.register("roles", { key: () => "one", resolve: async () => ({ open: true }) });
				if (!inRun) api.x = api.callee.fn;
				got.push(inRun ? await WHERE[where](api, (v) => void (v.x = v.callee.fn), make("fn", "call")) : await make("fn", "call")(api));
				await api.slothlet.shutdown();
			}
			expect(got).toStrictEqual([answer, answer]);
		});

		// The run reads the key at the node's own path, so a deny there refuses the call, whatever outside answers (#2362).
		it.each([
			["fn", "kept"],
			["fn", "call"]
		])("refuses %s, %s, with a deny on the node's own path", async (leaf, how) => {
			expect(await runAnswer(where, [`callee.${leaf}:call`], leaf, how)).toBe("PERMISSION_DENIED");
		});
	});
});
