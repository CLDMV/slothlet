/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-exact-key-deny-below-function.test.vitest.mjs
 *	@Date: 2026-12-22T18:39:01-08:00 (1797993541)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T18:39:01-08:00 (1797993541)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny on the exact path of an object a function holds, inside an object a run stored, covers the object's
 * members at every depth below it, as it does outside a run (#2220).
 *
 * Fixture: `api_tests/api_test_run_exact_key_deny`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_exact_key_deny");
const BASE = path.join(FIXTURE, "api");
const EXT = path.join(FIXTURE, "mods", "ext");

const CONFIGS = [];
for (const attribution of ["precise", "fast"]) {
	for (const tree of [false, true]) {
		for (const [mode, runtime] of [
			["eager", "async"],
			["lazy", "async"],
			["eager", "live"],
			["lazy", "live"]
		]) {
			CONFIGS.push({ mode, runtime, tree, attribution });
		}
	}
}

const TARGET = "mod.box.fn.obj";

/**
 * Store the object: a function holding an object, inside an object.
 * @param {object} v - The api, or a run's view.
 */
function setup(v) {
	v.mod.box = { fn: Object.assign(function () {}, { obj: { k: 1, deep: { k: 1 } } }) };
}

/**
 * What the caller `other` makes of the object at a depth below the function: read, listing, write and define.
 * @param {object} reader - The api, or a run's view, whose `other` is asked.
 * @param {string} at - The path of the object asked about.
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

describe.each(CONFIGS)(
	"an exact deny on an object a function holds, in a stored object — $mode / $runtime / tree $tree / attribution $attribution",
	({ mode, runtime, tree, attribution }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture with the deny for the caller `other`.
		 * @returns {Promise<void>}
		 */
		async function load() {
			const rules = [{ caller: "other.**", target: TARGET, effect: "deny" }];
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				scope: { isolation: "full" },
				permissions: { mode: "on", policy: "allow", caller: { attribution }, rules }
			});
			await api.other.read("mod.ready");
		}

		/**
		 * Run a callback in a full run, with a tree of its own when the config has one.
		 * @param {Function} body - The callback, given the run's view.
		 * @returns {Promise<*>} The callback's answer.
		 */
		async function inRun(body) {
			await load();
			return api.slothlet.context.run.self({}, async (view) => {
				if (tree) await api.slothlet.api.add("ext1", EXT);
				return body(view);
			});
		}

		/**
		 * The same setup, made by the host outside a run, under the same rule.
		 * @param {string} at - The path asked about.
		 * @returns {Promise<object>} The answers by name.
		 */
		async function outside(at) {
			await api.slothlet.shutdown();
			await load();
			setup(api);
			return asked(api, at);
		}

		const PLACES = {
			"the run itself": (view, at) => asked(view, at),
			"an inner run": (view, at) => api.slothlet.context.run.self({}, async (inner) => asked(inner, at)),
			"a run three deep": (view, at) =>
				api.slothlet.context.run.self({}, async (_) => api.slothlet.context.run.self({}, async (third) => asked(third, at)))
		};

		describe.each(Object.entries(PLACES))("in %s", (_place, ask) => {
			it("denies the members one level below the object", async () => {
				const inside = await inRun(async (view) => {
					setup(view);
					return ask(view, TARGET);
				});
				expect(inside.read).toBe("PERMISSION_DENIED");
				expect(inside).toEqual(await outside(TARGET));
			});

			it("denies the members two levels below the object", async () => {
				const at = `${TARGET}.deep`;
				const inside = await inRun(async (view) => {
					setup(view);
					return ask(view, at);
				});
				expect(inside.read).toBe("PERMISSION_DENIED");
				expect(inside.write).toBe("PERMISSION_DENIED");
				expect(inside.define).toBe("PERMISSION_DENIED");
				expect(inside.list).toEqual([]);
				expect(inside).toEqual(await outside(at));
			});
		});
	}
);
