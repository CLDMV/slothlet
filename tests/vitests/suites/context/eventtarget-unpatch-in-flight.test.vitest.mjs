/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/eventtarget-unpatch-in-flight.test.vitest.mjs
 *	@Date: 2026-11-29T02:26:49-08:00 (1795948009)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T02:38:38-08:00 (1795948718)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Turning the `EventTarget` patch off (the last instance shutting down) while listeners it wrapped are
 * still attached: what is in flight keeps working until it is done (#1076).
 *
 * @description
 * A listener added while the patch was on is attached as its wrapper. Once the patch is off, code that took the
 * listener on still removes it by the listener it passed, as it would with no patch at all:
 *
 * - `removeEventListener(type, listener)` still takes it off, so it no longer runs;
 * - the native `removeEventListener` comes back once the last such listener is gone, and not before;
 * - a listener added after the patch is off is added as it is;
 * - turning the patch on again while one is still attached keeps removing it;
 * - a `fetch` in flight when the patch goes off finishes, and its signal timing out later does nothing (the crash in
 *   #1076: undici's follower listener, left attached, threw on Node 26.13).
 * @module tests/vitests/suites/context/eventtarget-unpatch-in-flight
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { enableEventTargetPatching, disableEventTargetPatching } from "#helpers/eventtarget-context";

const PROBE = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../../../api_tests/api_test_eventtarget_in_flight/fetch-in-flight.mjs"
);
const NATIVE_REMOVE = EventTarget.prototype.removeEventListener;
const NATIVE_ADD = EventTarget.prototype.addEventListener;

afterEach(() => disableEventTargetPatching());

describe("Context > EventTarget patch turned off with listeners in flight", () => {
	it("still removes a listener added while patched by the listener it was added with", () => {
		enableEventTargetPatching();
		const target = new EventTarget();
		let seen = 0;
		const listener = () => seen++;
		target.addEventListener("x", listener);
		disableEventTargetPatching();
		target.dispatchEvent(new Event("x"));
		expect(seen).toBe(1);
		target.removeEventListener("x", listener);
		target.dispatchEvent(new Event("x"));
		expect(seen).toBe(1);
	});

	it("puts the native removeEventListener back once the last such listener is gone", () => {
		enableEventTargetPatching();
		const target = new EventTarget();
		const a = () => {};
		const b = { handleEvent() {} };
		target.addEventListener("x", a);
		target.addEventListener("y", b, true);
		disableEventTargetPatching();
		expect(EventTarget.prototype.addEventListener).toBe(NATIVE_ADD);
		expect(EventTarget.prototype.removeEventListener).not.toBe(NATIVE_REMOVE);
		target.removeEventListener("x", a);
		expect(EventTarget.prototype.removeEventListener).not.toBe(NATIVE_REMOVE);
		target.removeEventListener("y", b, true);
		expect(EventTarget.prototype.removeEventListener).toBe(NATIVE_REMOVE);
	});

	it("counts a once listener that ran and a listener its signal took off as gone", () => {
		enableEventTargetPatching();
		const target = new EventTarget();
		const controller = new AbortController();
		target.addEventListener("x", () => {}, { once: true });
		target.addEventListener("y", () => {}, { signal: controller.signal });
		disableEventTargetPatching();
		expect(EventTarget.prototype.removeEventListener).not.toBe(NATIVE_REMOVE);
		target.dispatchEvent(new Event("x"));
		controller.abort();
		expect(EventTarget.prototype.removeEventListener).toBe(NATIVE_REMOVE);
	});

	it("adds a listener as it is once the patch is off, and removes it natively", () => {
		enableEventTargetPatching();
		const target = new EventTarget();
		const kept = () => {};
		target.addEventListener("x", kept);
		disableEventTargetPatching();
		let seen = 0;
		const later = () => seen++;
		target.addEventListener("z", later);
		target.removeEventListener("z", later);
		target.dispatchEvent(new Event("z"));
		expect(seen).toBe(0);
		target.removeEventListener("x", kept);
		expect(EventTarget.prototype.removeEventListener).toBe(NATIVE_REMOVE);
	});

	it("keeps removing a listener from before when the patch is turned on again", () => {
		enableEventTargetPatching();
		const target = new EventTarget();
		let seen = 0;
		const listener = () => seen++;
		target.addEventListener("x", listener);
		disableEventTargetPatching();
		enableEventTargetPatching();
		target.removeEventListener("x", listener);
		target.dispatchEvent(new Event("x"));
		expect(seen).toBe(0);
		disableEventTargetPatching();
		expect(EventTarget.prototype.removeEventListener).toBe(NATIVE_REMOVE);
		expect(EventTarget.prototype.addEventListener).toBe(NATIVE_ADD);
	});

	it.each(["async", "live"])(
		"lets a fetch in flight at shutdown finish, and its signal timing out later does nothing (%s)",
		(runtime) => {
			const run = spawnSync(process.execPath, ["--conditions=slothlet-dev", PROBE, runtime], { encoding: "utf8", timeout: 30_000 });
			expect(run.stderr).not.toMatch(/Error/);
			expect(run.stdout.trim()).toBe("finished");
			expect(run.status).toBe(0);
		},
		40_000
	);
});
