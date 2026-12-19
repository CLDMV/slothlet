/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand_enroll/lib/values.mjs
 *	@Date: 2026-11-30T21:14:51-08:00 (1796102091)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:14:51-08:00 (1796102091)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The fixture's built-in values and the rows run on them, shared by the owner module and the plain-JS twin.
 *
 * @description
 * {@link makeValues} builds one set of values with their own call counters: a global `RegExp` subclass that counts
 * `exec`, a `Date` subclass that counts `toISOString` and a `String` subclass that counts `toString`. The owner module
 * exports one set; a test builds another as the plain-JS twin. {@link runRow} runs one row on a source of those values
 * (the owner's module through `api` or `self`, or the twin) and reports what the caller saw, so every expected value is
 * the twin's answer.
 * @module api_test_builtin_brand_enroll/lib/values
 */

/**
 * Build one set of values with fresh counters.
 * @returns {{re: RegExp, date: Date, str: String, map: Map, state: Function, reset: Function}} The values.
 */
export function makeValues() {
	const counts = { exec: 0, toISOString: 0, toString: 0 };
	class CountingRegExp extends RegExp {
		exec(input) {
			counts.exec++;
			return super.exec(input);
		}
	}
	class CountingDate extends Date {
		toISOString() {
			counts.toISOString++;
			return super.toISOString();
		}
	}
	class CountingString extends String {
		toString() {
			counts.toString++;
			return super.toString();
		}
	}
	const re = new CountingRegExp("a", "g");
	const date = new CountingDate(0);
	const str = new CountingString("abc");
	const map = new Map([["a", 1]]);
	return {
		re,
		date,
		str,
		map,
		state() {
			return { ...counts, lastIndex: re.lastIndex, time: Date.prototype.getTime.call(date), map: [...map] };
		},
		reset() {
			counts.exec = 0;
			counts.toISOString = 0;
			counts.toString = 0;
			re.lastIndex = 0;
			Date.prototype.setTime.call(date, 0);
			map.clear();
			map.set("a", 1);
		}
	};
}

/** The rows, by name. Each takes a source of values and a note for the replacer's calls. */
const OPS = {
	exec: (source) => RegExp.prototype.exec.call(source.re, "aaa"),
	toJSON: (source) => Date.prototype.toJSON.call(source.date),
	slice: (source) => String.prototype.slice.call(source.str, 1),
	replaceThrows: (source, note) =>
		String.prototype.replace.call("aXa", source.re, () => {
			note.replacer++;
			throw new Error("replacer");
		}),
	symbolReplace: (source) => RegExp.prototype[Symbol.replace].call(source.re, "aaa", "b")
};

/** Row names, in run order. */
export const ROWS = Object.freeze(Object.keys(OPS));

/**
 * What a caller sees of a thrown value.
 * @param {*} error - The thrown value.
 * @returns {object} Its name and code, and its message when it has no code.
 */
export function describeError(error) {
	return error?.code ? { name: error?.name, code: error.code } : { name: error?.name, message: error?.message };
}

/**
 * A row's answer in plain data.
 * @param {*} value - The answer.
 * @returns {*} Plain data for it.
 */
function plainData(value) {
	if (Array.isArray(value)) return { match: [...value], index: value.index, input: value.input };
	return value;
}

/**
 * Run one row on a source of values.
 * @param {string} name - A name from {@link ROWS}.
 * @param {object} source - Where `re`, `date` and `str` are read from.
 * @returns {{value?: *, error?: object, replacer: number}} What the caller saw.
 */
export function runRow(name, source) {
	const note = { replacer: 0 };
	try {
		return { value: plainData(OPS[name](source, note)), replacer: note.replacer };
	} catch (error) {
		return { error: describeError(error), replacer: note.replacer };
	}
}

/** The node's own member calls for the rows that have one (`re.exec(…)` instead of the prototype's member with `.call`). */
const OWN_OPS = {
	exec: (source) => source.re.exec("aaa"),
	replaceThrows: (source, note) =>
		source.re[Symbol.replace]("aXa", () => {
			note.replacer++;
			throw new Error("replacer");
		})
};

/**
 * Run a row through the node's own member call.
 * @param {string} name - `"exec"` or `"replaceThrows"`.
 * @param {object} source - Where `re` is read from.
 * @returns {{value?: *, error?: object, replacer: number}} What the caller saw.
 */
export function runOwnRow(name, source) {
	const note = { replacer: 0 };
	try {
		return { value: plainData(OWN_OPS[name](source, note)), replacer: note.replacer };
	} catch (error) {
		return { error: describeError(error), replacer: note.replacer };
	}
}
