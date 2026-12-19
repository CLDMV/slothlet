/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-lazy-queued.test.vitest.mjs
 *	@Date: 2026-12-12T13:55:25-08:00 (1797112525)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:49:13-08:00 (1797670153)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A closing of a folder the layout names, below a lazy folder that has not loaded, is refused at the
 * call with `API_STRUCTURE_CLOSE_REFUSED` — through the parent, through a reference held from before, and through a
 * module's `self`: nothing is queued for the load, no `WARNING_LAZY_WRITE_REFUSED` is reported, and the folder stays
 * open, writable and callable. The layout names the path before anything loads, so the closing waits for no load — a
 * folder holding only a lone default-export function included, whose node closes as a plain function does once it
 * has loaded.
 * @module tests/vitests/suites/proxies/api-structure-close-lazy-queued
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close_fnfolder");
const RUNTIMES = ["async", "live"];
const KINDS = ["freeze", "seal", "preventExtensions"];
const REFUSED = "API_STRUCTURE_CLOSE_REFUSED";
const STRUCTURE = ["ns.w", "ns.plug", "ns.wsub"];
const WAYS = [
	// Nothing the closing hands back is awaited: the refusal is answered at the call, and awaiting the node afterwards
	// is the row's own load of it.
	[
		"through the parent",
		(api, path, kind) => {
			Object[kind](at(api, path));
		}
	],
	[
		"through a reference held from before",
		(api, path, kind, held) => {
			Object[kind](held);
		}
	],
	// A module closing through `self` reads the folders itself: a host that has read them before may have started their
	// load already, and a folder reached directly after its parent loaded is refused at the call. So no reference is
	// held before this one.
	["through self, by a module", (api, path, kind) => api.leaves.closer.close(path, kind), false]
];

const at = (root, path) => path.split(".").reduce((node, key) => node[key], root);

/**
 * What a change answers: `ok`, or the code (or name and message) of what it threw.
 * @param {Function} change - The change.
 * @returns {Promise<string>} The answer.
 */
const answer = async (change) => {
	try {
		return await change();
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

describe.each(RUNTIMES)("a closing of a folder the layout names, below a lazy folder that has not loaded (%s)", (runtime) => {
	let api;
	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});
	const load = async () => (api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true }));

	describe.each(KINDS)("%s", (kind) => {
		describe.each(WAYS)("%s", (_way, close, holds = true) => {
			it.each(STRUCTURE)("%s is structure: the closing is refused at once, and the folder stays open", async (path) => {
				await load();
				const held = holds ? at(api, path) : undefined;
				expect(await answer(() => close(api, path, kind, held))).toBe(REFUSED);
				expect(api.slothlet.warnings.get().some((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED")).toBe(false);
				const node = await at(api, path);
				expect([Object.isExtensible(node), Object.isSealed(node), Object.isFrozen(node)]).toEqual([true, false, false]);
				node.mine = 1;
				expect(delete node.mine).toBe(true);
				expect(await node()).toBe(path.split(".")[1]);
			});

			it("ns.solo is a lone function: the closing is refused at once, and the node stays open and callable", async () => {
				await load();
				const held = holds ? at(api, "ns.solo") : undefined;
				expect(await answer(() => close(api, "ns.solo", kind, held))).toBe(REFUSED);
				expect(api.slothlet.warnings.get().some((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED")).toBe(false);
				await api.ns.solo;
				expect(Object.isExtensible(api.ns.solo)).toBe(true);
				expect(Reflect.set(api.ns.solo, "extra", 1)).toBe(true);
				expect(await api.ns.solo()).toBe("solo");
			});
		});
	});
});
