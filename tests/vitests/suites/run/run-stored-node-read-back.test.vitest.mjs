/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-stored-node-read-back.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A full-isolation run reads back its own write through a stored node (#1394 round 6).
 *
 * @description
 * The run's writes through a stored node land in the run's record (round 5), so its reads through the same node answer
 * from there too, as plain JS answers a write it just made: a set, a new member, a definition, a removal and a
 * prototype set all read back through the view, and a module's calls read back through the stored node and through the
 * module's own object, with an api.add in the run and without. The instance stays clean beside every read: the
 * module's object is exactly as it started and the run's key is gone from the instance.
 *
 * Fixture: `api_tests/api_test_run_view_r5` — `data.box` the plain object the test reads raw, `mod` whose functions
 * store `data.box` under the run's key, write through it and read it back, and `extra` a module the api.add rows add.
 * @module tests/vitests/suites/run/run-stored-node-read-back
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_view_r5/api");
const EXTRA = path.resolve("api_tests/api_test_run_view_r5/extra");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The object as the module holds it before any row wrote it. */
const cleanBox = JSON.stringify({ n: 0, inner: { n: 0 } });

describe.each(CONFIGS)("a full run reads back its own write through a stored node ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Boot the api, run one full-isolation run whose body answers what it read, and hand the api back.
	 * @param {function(object): (Promise<*>|*)} body - What the run does; its answer is the read.
	 * @returns {Promise<{api: object, answer: *}>} The api and what the run's read answered.
	 */
	async function runAndRead(body) {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.data.box;
		await api.mod.read;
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

	it("a set reads back through the view", async () => {
		const { api, answer } = await runAndRead((v) => {
			v.x = v.data.box;
			v.x.n = 5;
			return v.x.n;
		});
		expect(answer).toBe(5);
		expect(rawBox()).toBe(cleanBox);
		expect(api.x).toBeUndefined();
	});

	it("a removal reads back through the view", async () => {
		const { api, answer } = await runAndRead((v) => {
			v.x = v.data.box;
			v.x.n = 5;
			delete v.x.n;
			return "n" in v.x;
		});
		expect(answer).toBe(false);
		expect(rawBox()).toBe(cleanBox);
		expect(api.x).toBeUndefined();
	});

	it("a new member reads back through the view", async () => {
		const { api, answer } = await runAndRead((v) => {
			v.x = v.data.box;
			v.x.nw = 9;
			return v.x.nw;
		});
		expect(answer).toBe(9);
		expect(rawBox()).toBe(cleanBox);
		expect(api.x).toBeUndefined();
	});

	it("a definition reads back through the view", async () => {
		const { api, answer } = await runAndRead((v) => {
			v.x = v.data.box;
			Object.defineProperty(v.x, "dn", { value: 7, writable: true, enumerable: true, configurable: true });
			return v.x.dn;
		});
		expect(answer).toBe(7);
		expect(rawBox()).toBe(cleanBox);
		expect(api.x).toBeUndefined();
	});

	it("a prototype set reads back through the view", async () => {
		const { api, answer } = await runAndRead((v) => {
			v.x = v.data.box;
			Object.setPrototypeOf(v.x, { pn: 3 });
			return v.x.pn;
		});
		expect(answer).toBe(3);
		expect(rawBox()).toBe(cleanBox);
		expect(Object.getPrototypeOf(globalThis.RV5BOX.box)).toBe(Object.prototype);
		expect(api.x).toBeUndefined();
	});

	it("a module call reads back through the stored node", async () => {
		const { api, answer } = await runAndRead(async (v) => {
			await v.mod.store();
			await v.mod.write();
			return await v.mod.read();
		});
		expect(answer).toBe(5);
		expect(rawBox()).toBe(cleanBox);
		expect(api.x).toBeUndefined();
	});

	it("a module call reads back through the module's own object", async () => {
		const { api, answer } = await runAndRead(async (v) => {
			await v.mod.store();
			await v.mod.write();
			return await v.mod.readBox();
		});
		expect(answer).toBe(5);
		expect(rawBox()).toBe(cleanBox);
		expect(api.x).toBeUndefined();
	});

	it("a module call reads back with an api.add in the run", async () => {
		const { api, answer } = await runAndRead(async (v) => {
			await v.slothlet.api.add("extra", EXTRA);
			await v.mod.store();
			await v.mod.write();
			return await v.mod.read();
		});
		expect(answer).toBe(5);
		expect(rawBox()).toBe(cleanBox);
		expect(api.x).toBeUndefined();
	});
});
