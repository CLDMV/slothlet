/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_crossed_buffers/reader/reader.mjs
 *	@Date: 2026-12-01T08:13:51-08:00 (1796141631)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:26:50-08:00 (1796142410)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that runs the fixture's steps on the values another module hands it.
 * @module api_test_brand_crossed_buffers.reader
 */
import { self } from "@cldmv/slothlet/runtime";
import { bufferSteps, dateSteps, handedSteps } from "../lib/steps.mjs";

/**
 * Run the steps on the owner's values, each step on fresh ones.
 * @returns {object} The outcomes (see `handedSteps`).
 */
export function check() {
	return handedSteps({ buffer: () => self.owner.buffer(), ints: () => self.owner.ints() });
}

/**
 * Run the buffer steps on instances of the owner's own `SharedArrayBuffer` subclass, each step on a fresh one.
 * @returns {object} The outcomes (see `bufferSteps`).
 */
export function checkPool() {
	return bufferSteps(() => self.owner.pool());
}

/**
 * Run the date steps on instances of the owner's own `Date` subclass, each step on a fresh one.
 * @returns {object} The outcomes (see `dateSteps`).
 */
export function checkWhen() {
	return dateSteps(() => self.owner.when());
}

/**
 * Write through a view built over the owner's buffer, and through `Atomics` on its typed array.
 * @returns {boolean} Done.
 */
export function write() {
	new Uint8Array(self.owner.buffer())[0] = 3;
	Atomics.store(self.owner.ints(), 1, 6);
	return true;
}
