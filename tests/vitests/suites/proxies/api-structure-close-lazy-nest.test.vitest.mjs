/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-lazy-nest.test.vitest.mjs
 *	@Date: 2026-12-18T18:26:58-08:00 (1797647218)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T19:28:56-08:00 (1797650936)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A closing of a lazy folder below a lazy folder that has not loaded is refused at once when the layout
 * knows the path: `Object.freeze(api.nest.deep)` with `nest` unloaded and the scan naming `nest.deep` as a folder is
 * refused with `API_STRUCTURE_CLOSE_REFUSED` at the call, from the host, from a module through `self`, from a partial
 * run's view, and from a full run's view, in eager as in lazy — the same answer every route gives, where the queued
 * answer had the load refuse it after the fact. A path below a file node (a member of what a file exports) is not the
 * layout's to name: that closing stays queued for the load to judge.
 * @module tests/vitests/suites/proxies/api-structure-close-lazy-nest
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_1464_lazy_nest_close");
const RUNTIMES = ["async", "live"];
const KINDS = ["freeze", "seal", "preventExtensions"];
const REFUSED = "API_STRUCTURE_CLOSE_REFUSED";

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

describe.each(RUNTIMES)("a closing of a folder the layout names below an unloaded lazy folder ($runtime)", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	/** Load the instance lazily and touch one loaded member, so the rows below are about nodes that have not loaded. */
	const load = async () => {
		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		await api.closer;
	};

	/**
	 * The routes a closing takes. The run routes close through the run's view; the self route through a module's own
	 * `self`, which is the same node the host reads.
	 * @type {Array<[string, function(object, string): Promise<string>|function(object, string): string]>}
	 */
	const routes = [
		["the host", (api, kind) => answer(() => Object[kind](api.nest.deep))],
		["a module through self", (api, kind) => api.closer.close(kind)],
		[
			"a partial run's view",
			(api, kind) =>
				api.slothlet.context.scope({
					context: {},
					isolation: "partial",
					self: true,
					fn: (view) => answer(() => Object[kind](view.nest.deep))
				})
		],
		[
			"a full run's view",
			(api, kind) =>
				api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn: (view) => answer(() => Object[kind](view.nest.deep)) })
		]
	];

	it.each(routes.flatMap(([route, close]) => KINDS.map((kind) => [route, kind, close])))(
		"%s closing with %s is refused at once",
		async (route, kind, close) => {
			await load();
			expect(await close(api, kind)).toBe(REFUSED);
			expect(Object.isExtensible(api.nest.deep)).toBe(true);
			expect(Object.isExtensible(api.nest)).toBe(true);
			expect(await api.nest.deep.leaf.leaf()).toBe("leaf");
		}
	);

	it.each(KINDS)("eager gives the host the same refusal for %s", async (kind) => {
		const eager = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
		try {
			expect(answer(() => Object[kind](eager.nest.deep))).toBe(REFUSED);
		} finally {
			await eager.slothlet.shutdown();
		}
	});

	it.each(KINDS)("a closing of a member of what a file exports is queued, and the load takes it: the member is data", async (kind) => {
		await load();
		const seen = answer(() => Object[kind](api.nest.deep.leaf.holder));
		expect(seen).toBe("ok");
		await api.nest.deep.leaf;
		expect(api.slothlet.warnings.get().some((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED")).toBe(false);
		const node = api.nest.deep.leaf.holder;
		expect(kind === "freeze" ? Object.isFrozen(node) : kind === "seal" ? Object.isSealed(node) : !Object.isExtensible(node)).toBe(true);
	});
});
