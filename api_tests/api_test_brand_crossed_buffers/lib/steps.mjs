/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_crossed_buffers/lib/steps.mjs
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
 * @fileoverview Plain tables for the crossed-buffer suite: classes extending `Int32Array`, `ArrayBuffer` and
 * `SharedArrayBuffer`, the values an owner module hands another module, and the steps run on them: `Atomics` statics,
 * which take the typed array at argument 0, and typed-array and `DataView` constructors built over a buffer. Each step
 * is paired with the member path where there is one (`x[0]` next to `Atomics.load(x, 0)`). The same functions run on
 * plain values (the twin) and on what slothlet hands out.
 * @module api_test_brand_crossed_buffers.lib.steps
 */

/**
 * Run `fn` and report its answer, or the kind of error it threw.
 * @param {function(): *} fn - The step.
 * @returns {{value: *}|{threw: string}} The outcome.
 */
export function outcome(fn) {
	try {
		return { value: fn() };
	} catch (error) {
		return { threw: error instanceof TypeError ? "TypeError" : String(error?.code ?? error?.name ?? typeof error) };
	}
}

/**
 * Fresh classes extending the buffer kinds.
 * @returns {Record<string, Function>} The classes.
 */
export function makeClasses() {
	class Ints extends Int32Array {}
	class Buf extends ArrayBuffer {}
	class Shared extends SharedArrayBuffer {}
	return { Ints, Buf, Shared };
}

/**
 * Steps on a typed array of 32-bit integers with at least two elements.
 * @param {function(): Int32Array} make - Makes a fresh one.
 * @returns {Record<string, object>} Each step's outcome.
 */
export function intsSteps(make) {
	return {
		"member read": outcome(() => {
			const x = make();
			x[0] = 9;
			return x[0];
		}),
		"Atomics.load answers as the member read": outcome(() => {
			const x = make();
			x[0] = 9;
			return [Atomics.load(x, 0), x[0]];
		}),
		"Atomics.store writes what the member read then sees": outcome(() => {
			const x = make();
			return [Atomics.store(x, 1, 5), x[1]];
		}),
		"Atomics.add": outcome(() => {
			const x = make();
			x[0] = 9;
			return [Atomics.add(x, 0, 1), x[0]];
		}),
		"Atomics.compareExchange": outcome(() => {
			const x = make();
			x[0] = 2;
			return [Atomics.compareExchange(x, 0, 2, 4), x[0]];
		}),
		"at answers as the member read": outcome(() => {
			const x = make();
			x[0] = 9;
			return Int32Array.prototype.at.call(x, 0);
		})
	};
}

/**
 * Steps on a buffer of eight bytes.
 * @param {function(): ArrayBuffer} make - Makes a fresh one.
 * @returns {Record<string, object>} Each step's outcome.
 */
export function bufferSteps(make) {
	return {
		byteLength: outcome(() => make().byteLength),
		"new Uint8Array over it": outcome(() => new Uint8Array(make()).length),
		"new Uint8Array over part of it": outcome(() => new Uint8Array(make(), 2, 3).length),
		"new DataView over it": outcome(() => new DataView(make()).byteLength),
		"new Int32Array over it": outcome(() => new Int32Array(make()).length),
		"a view built over it shares its memory": outcome(() => {
			const b = make();
			new Uint8Array(b)[0] = 7;
			return [new Uint8Array(b)[0], new DataView(b).getUint8(0)];
		}),
		"new Date over it": outcome(() => Number.isNaN(new Date(make()).getTime()))
	};
}

/**
 * Steps on a date (no buffer, no typed array): the constructors and statics that take one answer as on any object.
 * @param {function(): Date} make - Makes a fresh one.
 * @returns {Record<string, object>} Each step's outcome.
 */
export function dateSteps(make) {
	return {
		getTime: outcome(() => make().getTime()),
		"new Uint8Array over it": outcome(() => new Uint8Array(make()).length),
		"Atomics.load on it": outcome(() => Atomics.load(make(), 0))
	};
}

/**
 * Make an instance of each class and run its steps.
 * @param {Record<string, Function>} classes - The classes, plain or as slothlet hands them out.
 * @returns {{ints: object, buf: object, shared: object}} The outcomes.
 */
export function runClassSteps(classes) {
	return {
		ints: intsSteps(() => new classes.Ints(4)),
		buf: bufferSteps(() => new classes.Buf(8)),
		shared: bufferSteps(() => new classes.Shared(8))
	};
}

/**
 * A buffer the owner hands over: eight bytes, the first 7, with a member of its own (so it is no plain buffer).
 * @returns {ArrayBuffer} The buffer.
 */
export function taggedBuffer() {
	const b = new ArrayBuffer(8);
	new Uint8Array(b)[0] = 7;
	b.tag = "x";
	return b;
}

/**
 * A typed array the owner hands over: four integers, the first 9, with a symbol member of its own.
 * @returns {Int32Array} The array.
 */
export function taggedInts() {
	const a = new Int32Array(4);
	a[0] = 9;
	a[Symbol.for("tag")] = 1;
	return a;
}

/**
 * The steps a reader runs on the values the owner hands it.
 * @param {{buffer: function(): ArrayBuffer, ints: function(): Int32Array}} owner - Makes each value fresh.
 * @returns {object} The outcomes.
 */
export function handedSteps(owner) {
	return {
		first: outcome(() => new Uint8Array(owner.buffer())[0]),
		buffer: bufferSteps(owner.buffer),
		ints: intsSteps(owner.ints)
	};
}
