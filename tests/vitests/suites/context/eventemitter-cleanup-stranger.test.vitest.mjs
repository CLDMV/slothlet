/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/eventemitter-cleanup-stranger.test.vitest.mjs
 *	@Date: 2026-11-29T22:43:16-08:00 (1796020996)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T22:48:07-08:00 (1796021287)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shutdown's emitter cleanup when an event's only listener in the table is a function slothlet never wrapped.
 *
 * @description
 * The cleanup puts each original listener back where the table still holds its wrapper. An entry that was replaced by
 * hand with a single function of its own is not one of slothlet's wrappers, so the cleanup leaves it as it is.
 * @module tests/vitests/suites/context/eventemitter-cleanup-stranger
 */

import { EventEmitter } from "node:events";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
	enableEventEmitterPatching,
	disableEventEmitterPatching,
	setApiContextChecker,
	cleanupEventEmitterResources
} from "#helpers/eventemitter-context";

describe("Context > EventEmitter > cleanup of a single listener slothlet never wrapped", () => {
	beforeAll(() => enableEventEmitterPatching());
	afterAll(() => {
		setApiContextChecker(null);
		disableEventEmitterPatching();
	});

	it("leaves a hand-placed single function as it is and still restores the event that holds a wrapper", () => {
		setApiContextChecker(() => true);
		const emitter = new EventEmitter();
		const a = () => {};
		const b = () => {};
		const stranger = () => {};
		emitter.on("x", a);
		emitter.on("y", b);
		setApiContextChecker(null);
		// "y" is replaced by hand with one function of its own; "x" still holds its wrapper.
		emitter._events.y = stranger;
		cleanupEventEmitterResources();
		expect(emitter._events.x).toBe(a);
		expect(emitter._events.y).toBe(stranger);
	});
});
