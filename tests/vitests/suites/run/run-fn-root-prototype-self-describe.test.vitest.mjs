/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-fn-root-prototype-self-describe.test.vitest.mjs
 *	@Date: 2026-12-31T00:00:00-08:00 (1798704000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T00:00:00-08:00 (1798704000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function root's `prototype` described through `self` inside a run answers as the plain function does (#1739).
 *
 * @description
 * Module code that describes the function api root's `prototype` through `self` inside a run is answered as a plain
 * function describes it — `writable: true, enumerable: false, configurable: false` (#1739). On the unfixed tree the
 * description answered `configurable: true`, and when a read outside any flow had already fixed the root's `prototype`
 * on the reader's target, the same describe threw the engine's proxy TypeError instead. The controls pin the routes
 * that already answered as the plain function does: the host's own describe and an ordinary module call outside any
 * flow.
 *
 * Fixture: `api_tests/api_test_1739_fn_root_proto` — a function api root (`root.mjs`) and `mod.view`, whose getter
 * describes the root's `prototype` through `self`, so the describe runs as module code in the reader's flow.
 * @module tests/vitests/suites/run/run-fn-root-prototype-self-describe
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_1739_fn_root_proto");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** What a plain function answers for its own `prototype`. */
const PLAIN = { writable: true, enumerable: false, configurable: false };

describe.each(CONFIGS)("a function root's prototype through self inside a run ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Boot the api and hand it back, with the module's view settled for a lazy read.
	 * @returns {Promise<object>} The api.
	 */
	async function build() {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		if (mode === "lazy") await api.mod.view;
		return api;
	}

	/**
	 * What the module's getter answers for the root's `prototype` inside a run: the describe runs as module code in
	 * the run's flow.
	 * @param {object} api - The api.
	 * @returns {Promise<object|undefined>} The description, or undefined.
	 */
	async function describeInsideRun(api) {
		return api.slothlet.context.run({}, async () => {
			const view = mode === "lazy" ? await api.mod.view : api.mod.view;
			return view().desc;
		});
	}

	it("the describe answers as the plain function does", async () => {
		const api = await build();
		const desc = await describeInsideRun(api);
		expect(desc).toMatchObject(PLAIN);
	});

	it("the describe answers as the plain function does after a read outside any flow fixed the prototype", async () => {
		const api = await build();
		const view = mode === "lazy" ? await api.mod.view : api.mod.view;
		const outside = view().desc;
		expect(outside).toMatchObject(PLAIN);
		const desc = await describeInsideRun(api);
		expect(desc).toMatchObject(PLAIN);
	});

	it("the host's own describe answers as the plain function does", async () => {
		const api = await build();
		expect(Object.getOwnPropertyDescriptor(api, "prototype")).toMatchObject(PLAIN);
	});

	it("an ordinary module call outside any flow answers as the plain function does", async () => {
		const api = await build();
		const view = mode === "lazy" ? await api.mod.view : api.mod.view;
		expect(view().desc).toMatchObject(PLAIN);
	});
});
