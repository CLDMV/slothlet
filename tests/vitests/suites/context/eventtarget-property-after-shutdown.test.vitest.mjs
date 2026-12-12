/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/eventtarget-property-after-shutdown.test.vitest.mjs
 *	@Date: 2026-11-29T10:00:38-08:00 (1795975238)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T10:06:37-08:00 (1795975597)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Turning the `on<event>` property patch off (the last instance shutting down) while handlers it wrapped
 * are still assigned: each reads back, and runs, as it was assigned (#1081).
 *
 * @description
 * A handler assigned while the patch was on is stored on the platform as its wrapper, and the patched getter hands the
 * handler back. When the patch is turned off, every handler still assigned through it is handed back to its target as
 * it was assigned, through the platform's own setter, and the native accessor is put back:
 *
 * - `target.onabort` reads back as the handler assigned, and the handler still runs;
 * - the native accessor is back at once;
 * - reassigning or clearing it works as usual afterwards;
 * - a handler set past the patch meanwhile stays as it is;
 * - turning the patch on again patches afresh, and turning it off again hands those handlers back too;
 * - an instance shut down with a handler still assigned leaves it readable as assigned.
 * @module tests/vitests/suites/context/eventtarget-property-after-shutdown
 */

import { describe, it, expect, afterEach } from "vitest";
import { enableEventTargetPropertyPatching, disableEventTargetPropertyPatching } from "#helpers/eventtarget-property-context";
import { setApiCallerPinner } from "#helpers/caller-pinning";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const NATIVE = Object.getOwnPropertyDescriptor(AbortSignal.prototype, "onabort");

/**
 * Pin every handler to a wrapper of its own, so what the platform stores differs from what was assigned.
 * @returns {void}
 */
function pinToWrappers() {
	setApiCallerPinner(
		(callback) =>
			function (...args) {
				return callback.apply(this, args);
			}
	);
}

/**
 * Whether the native `onabort` accessor is the one installed.
 * @returns {boolean} True when it is.
 */
function isNative() {
	const descriptor = Object.getOwnPropertyDescriptor(AbortSignal.prototype, "onabort");
	return descriptor.get === NATIVE.get && descriptor.set === NATIVE.set;
}

afterEach(() => {
	disableEventTargetPropertyPatching();
	setApiCallerPinner(null);
});

describe("Context > on<event> property patch turned off with handlers assigned", () => {
	it("reads a handler assigned while patched back as assigned, runs it, and puts the native accessor back", () => {
		pinToWrappers();
		enableEventTargetPropertyPatching();
		const controller = new AbortController();
		let seen = 0;
		const handler = () => seen++;
		controller.signal.onabort = handler;
		expect(isNative()).toBe(false);
		disableEventTargetPropertyPatching();
		expect(isNative()).toBe(true);
		expect(controller.signal.onabort).toBe(handler);
		controller.abort();
		expect(seen).toBe(1);
	});

	it("reassigns and clears a handler as usual once the patch is off", () => {
		pinToWrappers();
		enableEventTargetPropertyPatching();
		const first = new AbortController();
		const second = new AbortController();
		let seen = "";
		first.signal.onabort = () => (seen += "old");
		second.signal.onabort = () => (seen += "cleared");
		disableEventTargetPropertyPatching();
		const replacement = () => (seen += "new");
		first.signal.onabort = replacement;
		expect(first.signal.onabort).toBe(replacement);
		second.signal.onabort = null;
		expect(second.signal.onabort).toBe(null);
		first.abort();
		second.abort();
		expect(seen).toBe("new");
	});

	it("leaves a handler set past the patch as it is", () => {
		pinToWrappers();
		enableEventTargetPropertyPatching();
		const signal = new AbortController().signal;
		signal.onabort = () => {};
		const direct = () => {};
		NATIVE.set.call(signal, direct);
		disableEventTargetPropertyPatching();
		expect(signal.onabort).toBe(direct);
	});

	it("patches afresh when turned on again, and hands those handlers back when turned off again", () => {
		pinToWrappers();
		enableEventTargetPropertyPatching();
		const kept = new AbortController().signal;
		const handler = () => {};
		kept.onabort = handler;
		disableEventTargetPropertyPatching();
		enableEventTargetPropertyPatching();
		expect(isNative()).toBe(false);
		expect(kept.onabort).toBe(handler);
		const fresh = new AbortController().signal;
		const other = () => {};
		fresh.onabort = other;
		disableEventTargetPropertyPatching();
		expect(isNative()).toBe(true);
		expect(kept.onabort).toBe(handler);
		expect(fresh.onabort).toBe(other);
	});

	it("reads a handler back as assigned after the last instance shuts down", async () => {
		const { default: slothlet } = await import("@cldmv/slothlet");
		const api = await slothlet({ base: TEST_DIRS.API_TEST, runtime: "async", silent: true });
		const target = new AbortController();
		let seen = 0;
		const handler = () => seen++;
		target.signal.onabort = handler;
		expect(target.signal.onabort).toBe(handler);
		await api.shutdown();
		expect(target.signal.onabort).toBe(handler);
		target.abort();
		expect(seen).toBe(1);
		target.signal.onabort = null;
		expect(target.signal.onabort).toBe(null);
	});
});
