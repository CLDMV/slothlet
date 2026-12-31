/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-stored-node-view-write.test.vitest.mjs
 *	@Date: 2026-12-31T00:00:00-08:00 (1798704000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T02:32:50-08:00 (1798713170)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write on a member of a node a run stored under another node's key stays in the run (#1577).
 *
 * @description
 * A node view the run stores under a key of another node is a reference to instance state, not the run's own data:
 * a write made on a member read through the stored key is kept by the run's record, the way a write through the
 * node's own path is, and never reaches the instance (#1577). The controls pin the shape the fix has to keep: a
 * write through the node's own path is kept, a plain object the run stores under a node's key stays the run's own,
 * and a node stored under the run's own key writes through the run's view of the member (#1567, covered in full by
 * `run-stored-node-read-back`).
 *
 * Fixture: `api_tests/api_test_run_view_r5` — `data.box` the plain object the test reads raw (`globalThis.RV5BOX.box`),
 * with the nested member `inner` the recipe writes through.
 * @module tests/vitests/suites/run/run-stored-node-view-write
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_view_r5/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The object as the module holds it before any row wrote it. */
const cleanBox = JSON.stringify({ n: 0, inner: { n: 0 } });

describe.each(CONFIGS)("a stored node view is a reference, not the run's own ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Boot the api, warm the node the recipe writes through, run one full-isolation run, and hand the api back.
	 * @param {function(object): (Promise<*>|*)} body - What the run does; its answer is the read.
	 * @returns {Promise<{api: object, answer: *}>} The api and what the run's read answered.
	 */
	async function runAndRead(body) {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.data.box;
		const answer = await api.slothlet.context.run.self({ who: "r" }, async (view) => await body(view, api));
		return { api, answer };
	}

	/**
	 * What the module's object holds after the run, as the test reads it raw.
	 * @returns {string} Its JSON.
	 */
	function rawBox() {
		return JSON.stringify(globalThis.RV5BOX.box);
	}

	/**
	 * What the api answers for the nested member after the run, with the lazy stand-in awaited first.
	 * @param {object} api - The api the run ran on.
	 * @returns {Promise<*>} The member's value as the api answers it.
	 */
	async function apiInner(api) {
		const box = await api.data.box;
		return box?.inner?.n;
	}

	it("a write on a member read through a node stored under another node's key stays in the run", async () => {
		const { api, answer } = await runAndRead(async (v) => {
			v.data.holder = v.data.box;
			v.data.holder.inner.n = 5;
			return v.data.holder.inner.n;
		});
		expect(answer).toBe(5);
		expect(rawBox()).toBe(cleanBox);
		expect(await apiInner(api)).toBe(0);
	});

	it("a removal on a member read through a node stored under another node's key stays in the run", async () => {
		const { api, answer } = await runAndRead(async (v) => {
			v.data.holder = v.data.box;
			delete v.data.holder.inner.n;
			return "n" in v.data.holder.inner;
		});
		expect(answer).toBe(false);
		expect(rawBox()).toBe(cleanBox);
		expect(await apiInner(api)).toBe(0);
	});

	it("a definition on a member read through a node stored under another node's key stays in the run", async () => {
		const { api, answer } = await runAndRead(async (v) => {
			v.data.holder = v.data.box;
			Object.defineProperty(v.data.holder.inner, "dn", { value: 7, writable: true, enumerable: true, configurable: true });
			return v.data.holder.inner.dn;
		});
		expect(answer).toBe(7);
		expect(rawBox()).toBe(cleanBox);
		expect(await apiInner(api)).toBe(0);
	});

	it("a prototype set on a node stored under another node's key stays in the run", async () => {
		const { api, answer } = await runAndRead(async (v) => {
			v.data.holder = v.data.box;
			Object.setPrototypeOf(v.data.holder.inner, { pn: 3 });
			return v.data.holder.inner.pn;
		});
		expect(answer).toBe(3);
		expect(rawBox()).toBe(cleanBox);
		expect(await apiInner(api)).toBe(0);
	});

	it("a write through the node's own path is kept, as before", async () => {
		const { api, answer } = await runAndRead(async (v) => {
			v.data.box.inner.n = 7;
			return v.data.box.inner.n;
		});
		expect(answer).toBe(7);
		expect(rawBox()).toBe(cleanBox);
		expect(await apiInner(api)).toBe(0);
	});

	it("a plain object stored under a node's key stays the run's own", async () => {
		const { api, answer } = await runAndRead(async (v) => {
			v.data.spot = { n: 0 };
			v.data.spot.n = 9;
			return v.data.spot.n;
		});
		expect(answer).toBe(9);
		expect(rawBox()).toBe(cleanBox);
		expect(api.data.spot).toBeUndefined();
	});

	it("a write on a member of a node stored under the run's own key stays in the run, every mode", async () => {
		const { api, answer } = await runAndRead(async (v) => {
			v.holder = v.data.box;
			v.holder.inner.n = 5;
			return v.holder.inner.n;
		});
		expect(answer).toBe(5);
		expect(rawBox()).toBe(cleanBox);
		expect(await apiInner(api)).toBe(0);
	});
});
