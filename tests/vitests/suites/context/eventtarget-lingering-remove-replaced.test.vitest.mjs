/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/eventtarget-lingering-remove-replaced.test.vitest.mjs
 *	@Date: 2026-11-29T23:08:52-08:00 (1796022532)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:19:24-08:00 (1796023164)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The `removeEventListener` patch left in place after the patching is off, when other code replaced it.
 *
 * @description
 * Turned off while a listener it wrapped is still attached, the patch leaves its `removeEventListener` in place until
 * that listener is gone, then puts back what it wrapped (eventtarget-unpatch-in-flight). Code that put its own method
 * over it meanwhile keeps it: the removal still reaches the patch through that method, and the patch does not write
 * over a method it no longer holds.
 * @module tests/vitests/suites/context/eventtarget-lingering-remove-replaced
 */

import { describe, it, expect, afterEach } from "vitest";
import { enableEventTargetPatching, disableEventTargetPatching } from "#helpers/eventtarget-context";

const NATIVE_REMOVE = EventTarget.prototype.removeEventListener;

afterEach(() => {
	disableEventTargetPatching();
	EventTarget.prototype.removeEventListener = NATIVE_REMOVE;
});

describe("Context > EventTarget > lingering remove patch replaced by other code", () => {
	it("removes the listener through the other code's method and leaves that method in place", () => {
		enableEventTargetPatching();
		const target = new EventTarget();
		let seen = 0;
		const listener = () => seen++;
		target.addEventListener("x", listener);
		disableEventTargetPatching();

		const lingering = EventTarget.prototype.removeEventListener;
		expect(lingering).not.toBe(NATIVE_REMOVE);
		const calls = [];
		const theirs = function (...args) {
			calls.push(args[0]);
			return Reflect.apply(lingering, this, args);
		};
		EventTarget.prototype.removeEventListener = theirs;

		target.removeEventListener("x", listener);
		target.dispatchEvent(new Event("x"));
		expect(seen).toBe(0);
		expect(calls).toEqual(["x"]);
		expect(EventTarget.prototype.removeEventListener).toBe(theirs);
	});
});
