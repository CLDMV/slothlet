/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-node-clone-held-views.test.vitest.mjs
 *	@Date: 2026-11-30T06:10:12-08:00 (1796047812)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:51-08:00 (1798825611)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview The platform's cloning functions on a view a module keeps across a permission mode switch, and on a
 * function a module reads in a run.
 * @description
 * A module that read another module's `Date` through `self` while the permission system was on still holds a view of it
 * after the host switches the system off; `structuredClone` of that view gives the date, as it does on the date itself.
 * A function read through `self` inside a run, or handed back by another module's call, is refused, as the platform
 * refuses any function.
 * @module tests/vitests/suites/proxies/api-node-clone-held-views
 */

import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = resolve("api_tests/api_test_clone_held_views");

/**
 * Load the host and mount the owner and the reader as modules of their own.
 * @param {object} config - Slothlet config beside the base.
 * @returns {Promise<object>} The api.
 */
async function mount(config) {
	const loaded = await slothlet({ base: join(ROOT, "host"), silent: true, ...config });
	for (const name of ["owner", "reader"]) await loaded.slothlet.api.add(name, join(ROOT, name), { id: name });
	return loaded;
}

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	api = await shutdownTestApi(api);
});

describe.each(matrix)("cloning views a module holds ($mode, $runtime)", ({ mode, runtime }) => {
	it("a date read with the permission system on clones as the date after it is switched off", async () => {
		api = await mount({ mode, runtime, permissions: { policy: "allow" } });
		await api.reader.hold();
		expect(await api.reader.heldIsView()).toBe(true);
		api.slothlet.permissions.control.mode("off");
		expect(await api.reader.cloneHeld()).toEqual({ time: structuredClone(new Date(0)).getTime() });
	});

	it("a function read through self in a run is refused, as a function is", async () => {
		api = await mount({ mode, runtime });
		let plain;
		try {
			structuredClone(() => "acted");
		} catch (error) {
			plain = { error: error.name };
		}
		const inRun = await api.slothlet.context.run({}, () => api.reader.cloneAct());
		expect(inRun).toEqual(plain);
	});

	it("a function another module made and handed back is refused, as a function is", async () => {
		api = await mount({ mode, runtime, permissions: { policy: "allow" } });
		let plain;
		try {
			structuredClone(() => 1);
		} catch (error) {
			plain = { error: error.name };
		}
		expect(await api.reader.cloneMade()).toEqual(plain);
	});
});
