/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-run-unloaded.test.vitest.mjs
 *	@Date: 2026-12-13T22:05:00-08:00 (1797228300)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T04:39:17-08:00 (1797856757)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Closing an unloaded lazy node itself through a run is refused as outside one: a folder that has not
 * loaded is api structure to a run's view as to the instance, so with the option off the host's closing of it through the
 * run's view, a module's closing through its own `self` inside the run, and a closing through a reference kept from before
 * the run are all refused, in a full isolation as in a partial one, and a definition that would fix a member on it is
 * refused too. What the node turns out to be does not decide the answer. A close of a path below an unloaded folder is the
 * load's to judge — it stays queued and the load takes it where it lands — so no row here closes one (#1357).
 * @module tests/vitests/suites/proxies/api-structure-close-run-unloaded
 */
import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close_run_unloaded/api");
const RUNTIMES = ["async", "live"];
const REFUSED = "API_STRUCTURE_CLOSE_REFUSED";
const TARGETS = [
	["the root", (view) => view, ""],
	["a folder", (view) => view.top, "top"],
	["a nested folder", (view) => view.top.mid, "top.mid"]
];

/**
 * What a change answers: `ok`, or the code (or name and message) of what it threw.
 * @param {Function} change - The change.
 * @returns {string} The answer.
 */
const answer = (change) => {
	try {
		change();
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

describe.each(RUNTIMES)("closing an unloaded lazy node through a run ($runtime)", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/** Load the instance lazily and touch one loaded member, so the folder rows below are about nodes that have not loaded. */
	const load = async () => {
		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		await api.leaf;
	};

	it.each([TARGETS[0], TARGETS[1]])("Object.freeze on the view of %s is refused in a full isolation", async (_name, at) => {
		await load();
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "full",
			self: true,
			fn: (view) => answer(() => Object.freeze(at(view)))
		});
		expect(seen).toBe(REFUSED);
		expect(Object.isExtensible(api.top)).toBe(true);
	});

	it.each([TARGETS[0], TARGETS[1]])("Object.freeze on %s is refused in a partial isolation", async (_name, at) => {
		await load();
		const seen = await api.slothlet.context.scope({
			context: {},
			isolation: "partial",
			self: true,
			fn: (view) => answer(() => Object.freeze(at(view)))
		});
		expect(seen).toBe(REFUSED);
		expect(Object.isExtensible(api.top)).toBe(true);
	});

	it.each([TARGETS[0], TARGETS[1]])("a module's closing of %s through self inside a run is refused", async (_name, _at, path) => {
		await load();
		await api.closer;
		const seen = await api.slothlet.context.run({}, () => api.closer.close(path, "freeze"));
		expect(seen).toBe(REFUSED);
		expect(Object.isExtensible(api.top)).toBe(true);
	});

	it.each([TARGETS[0], TARGETS[1]])("a closing through a reference kept from before the run is refused inside one", async (_name, at) => {
		await load();
		const kept = at(api);
		const seen = await api.slothlet.context.run({}, () => answer(() => Object.freeze(kept)));
		expect(seen).toBe(REFUSED);
		expect(Object.isExtensible(api.top)).toBe(true);
	});

	it.each([["a folder", (view) => view.top]])(
		"a non-configurable definition on the unloaded view of %s is refused, and the member is not fixed",
		async (_name, at) => {
			await load();
			const seen = await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				self: true,
				fn: (view) => [answer(() => Object.defineProperty(at(view), "q", { value: 1, configurable: false })), "q" in at(view)]
			});
			expect(seen).toEqual([REFUSED, false]);
			expect("q" in api.top).toBe(false);
		}
	);
});
