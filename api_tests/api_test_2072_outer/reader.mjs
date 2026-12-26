/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_outer/reader.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:47:36-08:00 (1798058856)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Stringify `self.outer` from inside the instance, answering what the walk did.
 * @returns {{ok: boolean, json?: string, code?: string, last?: string}} What the walk did.
 */
export function stringifyOuter() {
	try {
		return { ok: true, json: JSON.stringify(self.outer) };
	} catch (error) {
		return { ok: false, code: error?.code, last: error.message.split("\n").at(-1).trim() };
	}
}

/**
 * Read `self.obj.in.back` from inside the instance, answering "node" or the code of what it threw.
 * @returns {string} What the read answers.
 */
export function readObjBack() {
	try {
		return self.obj.in.back === self.obj ? "node" : "other";
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read `self.obj.in.back.s` from inside the instance, answering the value or the code of what it threw.
 * @returns {string|number} What the read answers.
 */
export function readObjBackS() {
	try {
		return self.obj.in.back.s;
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read `self.obj.s` from inside the instance, answering the value or the code of what it threw.
 * @returns {string|number} What the read answers.
 */
export function readObjS() {
	try {
		return self.obj.s;
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read `self.box.in.back` from inside the instance, answering "node" or the code of what it threw.
 * @returns {string} What the read answers.
 */
export function readBoxBack() {
	try {
		return self.box.in.back === self.box ? "node" : "other";
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read `self.box.in.back.s` from inside the instance, answering the value or the code of what it threw.
 * @returns {string|number} What the read answers.
 */
export function readBoxBackS() {
	try {
		return self.box.in.back.s;
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read `self.box.s` from inside the instance, answering the value or the code of what it threw.
 * @returns {string|number} What the read answers.
 */
export function readBoxS() {
	try {
		return self.box.s;
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read `self.outer[2].up` from inside the instance, answering "node" or the code of what it threw.
 * @returns {string} What the read answers.
 */
export function readUp() {
	try {
		return self.outer[2].up === self.outer ? "node" : "other";
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read `self.outer[2].up[0]` from inside the instance, answering the value or the code of what it threw.
 * @returns {string|number} What the read answers.
 */
export function readUp0() {
	try {
		return self.outer[2].up[0];
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read `self.outer[0]` from inside the instance, answering the value or the code of what it threw.
 * @returns {string|number} What the read answers.
 */
export function readOwn0() {
	try {
		return self.outer[0];
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read `self.elem[0].n` from inside the instance, answering the value or the code of what it threw.
 * @returns {string|number} What the read answers.
 */
export function readElemN() {
	try {
		return self.elem[0].n;
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read `self.elem[2].up[0].n` from inside the instance, answering the value or the code of what it threw.
 * @returns {string|number} What the read answers.
 */
export function readElemUpN() {
	try {
		return self.elem[2].up[0].n;
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read `self.elem[2].up` from inside the instance, answering "node" or the code of what it threw.
 * @returns {string} What the read answers.
 */
export function readElemUp() {
	try {
		return self.elem[2].up === self.elem ? "node" : "other";
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Write `self.outer[0] = 5`, then read `self.outer[2].up[0]` from inside the instance, answering the value or the code
 * of what it threw.
 * @returns {string|number} What the read answers.
 */
export function writeThenReadUp() {
	try {
		self.outer[0] = 5;
		return self.outer[2].up[0];
	} catch (error) {
		return error?.code ?? "threw";
	}
}
