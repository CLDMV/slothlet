/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_edges/lib/ops.mjs
 *	@Date: 2026-12-12T00:50:00-08:00 (1797065400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:50:00-08:00 (1797065400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a node answers for a member, and what a write through an object inheriting from it does, as plain
 * objects answer it: the expected answer is the one a plain object whose member reads as the node's does.
 * @module api_test_heir_edges.lib.ops
 */

/**
 * What an object reports for `ro`, or the error that reading it threw.
 * @param {object} o - The object.
 * @returns {Array<*>|{threw: string}|null} `[writable, value, typeof get]`, null for no own member, or the error's code.
 */
export function describeRo(o) {
	try {
		const d = Object.getOwnPropertyDescriptor(o, "ro");
		return d ? [d.writable, d.value, typeof d.get] : null;
	} catch (error) {
		return { threw: error.code ?? error.constructor.name };
	}
}

/**
 * Write `ro` through an object inheriting from another.
 * @param {object} heir - The object.
 * @returns {Array<*>} What it threw or that it took the write, and whether the object holds `ro` of its own.
 */
export function heirWrite(heir) {
	try {
		heir.ro = 2;
		return ["taken", Object.hasOwn(heir, "ro")];
	} catch (error) {
		return [error.code ?? error.constructor.name, Object.hasOwn(heir, "ro")];
	}
}

/**
 * What the write through an heir answers on a plain object whose `ro` reads as `read` does.
 * @param {Array<*>|{threw: string}|null} read - A {@link describeRo} answer.
 * @returns {Array<*>} The answer of {@link heirWrite}.
 */
export function plainWrite(read) {
	if (read !== null && !Array.isArray(read)) return [read.threw, false];
	const o = {};
	if (read !== null) {
		if (read[2] === "function") Object.defineProperty(o, "ro", { get: () => 1, configurable: true, enumerable: true });
		else Object.defineProperty(o, "ro", { value: read[1], writable: read[0], configurable: true, enumerable: true });
	}
	return heirWrite(Object.create(o));
}

/**
 * Define `ro` read-only on an object.
 * @param {object} o - The object.
 * @returns {void}
 */
export function defineRo(o) {
	Object.defineProperty(o, "ro", { value: 1, writable: false, enumerable: true, configurable: true });
}
