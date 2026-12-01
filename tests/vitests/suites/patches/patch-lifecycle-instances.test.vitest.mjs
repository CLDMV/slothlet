/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/patches/patch-lifecycle-instances.test.vitest.mjs
 *	@Date: 2026-11-30T21:14:45-08:00 (1796102085)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:50:32-08:00 (1796104232)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The patches through real instances: installed with the first instance, kept across a reload and a
 * restart without being taken off in between, and taken off with the last shutdown.
 *
 * @description
 * A patched member keeps its identity while some holder holds the patch, and gets a new wrapper when the patch is
 * installed again after it came off. So "the same function before and after" is how a test sees that nothing was
 * uninstalled in between. `globalThis.Function` is the code-capabilities patch's, and
 * `EventTarget.prototype.addEventListener` the event-target patch's.
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

/** @type {object[]} */
let open = [];

/**
 * Load an instance over the basic fixture.
 * @param {object} [config] - Extra config.
 * @returns {Promise<object>} Its api.
 */
async function load(config = {}) {
	const api = await slothlet({ base: TEST_DIRS.API_TEST, mode: "eager", silent: true, ...config });
	open.push(api);
	return api;
}

afterEach(async () => {
	for (const api of open) await api.shutdown().catch(() => {});
	open = [];
});

/**
 * The members the test reads.
 * @returns {{Function: Function, addEventListener: Function}} Them, now.
 */
function members() {
	return { Function: globalThis.Function, addEventListener: EventTarget.prototype.addEventListener };
}

describe.each(["async", "live"])("Patches > lifecycle through instances (%s runtime)", (runtime) => {
	it("installs with the first instance and takes them off with the last", async () => {
		const before = members();
		const first = await load({ runtime });
		const installed = members();
		expect(installed.Function).not.toBe(before.Function);
		expect(installed.addEventListener).not.toBe(before.addEventListener);
		const second = await load({ runtime });
		expect(members()).toEqual(installed);
		await first.shutdown();
		expect(members().Function).toBe(installed.Function);
		expect(members().addEventListener).toBe(installed.addEventListener);
		await second.shutdown();
		expect(members().Function).toBe(before.Function);
		expect(members().addEventListener).toBe(before.addEventListener);
	});

	it("keeps every patched member across a reload", async () => {
		const api = await load({ runtime });
		const installed = members();
		await api.slothlet.reload();
		expect(members().Function).toBe(installed.Function);
		expect(members().addEventListener).toBe(installed.addEventListener);
	});

	it("keeps every patched member across a restart", async () => {
		const api = await load({ runtime });
		const installed = members();
		await api.slothlet.restart();
		expect(members().Function).toBe(installed.Function);
		expect(members().addEventListener).toBe(installed.addEventListener);
	});

	it("keeps every patched member across a restart with permissions on", async () => {
		const api = await load({ runtime, permissions: { policy: "allow", rules: [] } });
		const installed = members();
		await api.slothlet.restart();
		expect(members().Function).toBe(installed.Function);
		expect(members().addEventListener).toBe(installed.addEventListener);
	});

	it("takes them off after a restart once the instance shuts down", async () => {
		const before = members();
		const api = await load({ runtime });
		await api.slothlet.restart();
		await api.shutdown();
		expect(members().Function).toBe(before.Function);
		expect(members().addEventListener).toBe(before.addEventListener);
	});
});
