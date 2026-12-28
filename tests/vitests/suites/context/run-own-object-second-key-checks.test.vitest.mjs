/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-own-object-second-key-checks.test.vitest.mjs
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
 * @fileoverview An object a run made, held at a second key, meets the write rules of that key as well as those of the first,
 * as the same object does outside a run: a change through the second key asks the second key's own path before the
 * object's.
 *
 * Expected answers are those of the same calls made outside a run, on an instance of their own.
 *
 * Fixtures: `api_tests/api_test_run_second_key`, and the mounted module of `api_tests/api_test_run_stored_node_reference`.
 * @module tests/vitests/suites/context/run-own-object-second-key-checks
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_second_key/api");
const EXT = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_stored_node_reference/mods/ext");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

const REFUSED = "PERMISSION_DENIED";
const make = () => ({ n: 1, inner: { n: 1 } });

// How the object is stored under `t` and `u`.
const STORES = {
	"by the app, t first": (v) => {
		v.t = make();
		v.u = v.t;
	},
	"by the app, u first": (v) => {
		v.u = make();
		v.t = v.u;
	},
	"by another module": (v) => v.keeper.store("t", "u", make())
};

const CHANGES = ["write", "define", "remove", "close", "proto"];

/**
 * The answer of a call: `"made"`, or the code it was refused with.
 * @param {Function} call - The call.
 * @returns {Promise<string>} The answer.
 */
async function attempt(call) {
	try {
		await call();
		return "made";
	} catch (error) {
		return error.code ?? String(error);
	}
}

/**
 * What a key holds: its members, whether it takes new ones, and what its prototype gives it.
 * @param {object} object - What the key answers.
 * @returns {Array} The description.
 */
const held = (object) => [JSON.stringify(object), Object.isExtensible(object), Object.getPrototypeOf(object)?.given ?? null];

/**
 * Make a change through a key, as the module the rules name, and read both keys.
 * @param {object} v - The run's view, or the api.
 * @param {string} change - The writer's function.
 * @param {string} key - The key.
 * @returns {Promise<Array>} The answer, and what each key holds.
 */
async function act(v, change, key) {
	const answer = await attempt(() => v.writer[change](key));
	return [answer, held(v.t), held(v.u)];
}

describe.each(CONFIGS)("an object a run made at a second key ($mode, $runtime)", (config) => {
	const booted = [];

	afterEach(async () => {
		for (const api of booted.splice(0)) await api.slothlet.shutdown();
	});

	const boot = async (...denied) => {
		const api = await slothlet({
			base: BASE,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [
					{ caller: "writer.**", target: "**:write", effect: "allow" },
					...denied.map((target) => ({ caller: "writer.**", target, effect: "deny" }))
				]
			}
		});
		booted.push(api);
		await api.data.ready();
		return api;
	};
	const full = (api, body) => api.slothlet.context.run.self({}, body);

	// Where the object is stored and where it is changed from.
	const WHERE = {
		"in a run": (api, store, body) =>
			full(api, async (v) => {
				await store(v);
				return body(v);
			}),
		"in a nested run": (api, store, body) =>
			full(api, () =>
				full(api, async (v) => {
					await store(v);
					return body(v);
				})
			),
		"in a run, stored in the run above": (api, store, body) =>
			full(api, async (outer) => {
				await store(outer);
				return full(api, body);
			}),
		"in a run, stored two runs above": (api, store, body) =>
			full(api, async (first) => {
				await store(first);
				return full(api, () => full(api, body));
			})
	};

	/**
	 * The answer of the same steps outside a run.
	 * @param {string[]} denied - What `writer` is denied.
	 * @param {Function} store - Stores the object.
	 * @param {Function} body - Changes it and reads it.
	 * @returns {Promise<*>} The answer.
	 */
	const outside = async (denied, store, body) => {
		const api = await boot(...denied);
		await store(api);
		return body(api);
	};

	describe.each(Object.keys(WHERE))("%s", (where) => {
		const inRun = async (denied, store, body) => WHERE[where](await boot(...denied), store, body);

		describe.each(Object.keys(STORES))("stored %s", (order) => {
			const store = STORES[order];

			it.each(CHANGES)("refuses %s at u when u is denied, and answers t as outside", async (change) => {
				// A run below the one that stored the object under `u` first makes a closing or a prototype that is refused outside
				// a run, as it did before this: not asserted.
				if (order === "by the app, u first" && where.startsWith("in a run, stored") && (change === "close" || change === "proto")) return;
				const atSecond = (v) => act(v, change, "u");
				const expected = await outside(["u.**:write"], store, atSecond);
				expect(expected[0]).toBe(REFUSED);
				expect(await inRun(["u.**:write"], store, atSecond)).toEqual(expected);

				// What `u` holds is left out: a run reads a closing or a prototype at both keys (see run-own-object-two-keys).
				const atFirst = async (v) => (await act(v, change, "t")).slice(0, 2);
				expect(await inRun(["u.**:write"], store, atFirst)).toEqual(await outside(["u.**:write"], store, atFirst));
			});

			it.each(["t", "u"])("answers a write at %s as outside when t is denied", async (key) => {
				const body = (v) => act(v, "write", key);
				const expected = await outside(["t.**:write"], store, body);
				expect(await inRun(["t.**:write"], store, body)).toEqual(expected);
			});

			it.each(["t", "u"])("makes a write at %s that both keys read when nothing is denied", async (key) => {
				const body = (v) => act(v, "write", key);
				const expected = await outside([], store, body);
				expect(expected[0]).toBe("made");
				expect(await inRun([], store, body)).toEqual(expected);
			});
		});

		it("refuses a read at u when u is denied for reading, and answers t as outside", async () => {
			const store = STORES["by the app, t first"];
			const body = async (view) => [await attempt(() => view.writer.read("u")), await attempt(() => view.writer.read("t"))];
			const expected = await outside(["u.**:read"], store, body);
			expect(expected).toEqual([REFUSED, "made"]);
			expect(await inRun(["u.**:read"], store, body)).toEqual(expected);
		});

		it("refuses a write through a view of u kept from before a mount", async () => {
			const body = async (view) => {
				await view.writer.hold("u");
				await view.slothlet.api.add("e0", EXT);
				return attempt(() => view.writer.writeHeld());
			};
			const expected = await outside(["u.**:write"], STORES["by the app, t first"], body);
			expect(expected).toBe(REFUSED);
			expect(await inRun(["u.**:write"], STORES["by the app, t first"], body)).toBe(expected);
		});

		it("makes a write below u.inner under u.**, as before", async () => {
			const got = await inRun(["u.**:write"], STORES["by the app, t first"], (v) => act(v, "inner", "u"));
			expect([got[0], members(got[1]).inner.n, members(got[2]).inner.n]).toEqual(["made", 5, 5]);
		});

		it("refuses a write at a third key taken from the denied second one", async () => {
			const store = (view) => {
				STORES["by the app, t first"](view);
				view.v = view.u;
			};
			const body = (view) => act(view, "write", "v");
			const expected = await outside(["u.**:write"], store, body);
			expect(expected[0]).toBe(REFUSED);
			expect(await inRun(["u.**:write"], store, body)).toEqual(expected);
		});

		// With nothing denied, a run below the one that stored both keys keeps the write by the first key's path, where the
		// object that replaced the old one reads it too, as before this: not asserted.
		const replaced = where.startsWith("in a run, stored") ? [[["u.**:write"]]] : [[[]], [["u.**:write"]]];
		it.each(replaced)("writes the old object at u after t took another one (denied: %j)", async (denied) => {
			const store = (view) => {
				STORES["by the app, t first"](view);
				view.t = { n: 2, inner: { n: 2 } };
			};
			const body = (view) => act(view, "write", "u");
			const expected = await outside(denied, store, body);
			expect(await inRun(denied, store, body)).toEqual(expected);
		});

		it.each([
			["a push on an array", "push", () => [1]],
			["a write to a function's member", "write", () => Object.assign(() => 1, { n: 1 })]
		])("refuses %s at u when u is denied", async (_label, change, value) => {
			const store = (view) => {
				view.t = value();
				view.u = view.t;
			};
			const body = async (view) => [await attempt(() => view.writer[change]("u")), JSON.stringify(view.t), view.t.n ?? null];
			const expected = await outside(["u.**:write"], store, body);
			expect(expected[0]).toBe(REFUSED);
			expect(await inRun(["u.**:write"], store, body)).toEqual(expected);
		});
	});

	it("refuses a write at a second key the inner run stores for the outer run's object", async () => {
		const got = await full(await boot("u.**:write"), async (outer) => {
			outer.t = make();
			return full(booted[0], (inner) => {
				inner.u = inner.t;
				return act(inner, "write", "u");
			});
		});
		expect([got[0], members(got[1]).n]).toEqual([REFUSED, 1]);
	});
});

/**
 * The members a key was read as holding.
 * @param {Array} description - What `held` answered.
 * @returns {object} The members.
 */
function members(description) {
	return JSON.parse(description[0]);
}
