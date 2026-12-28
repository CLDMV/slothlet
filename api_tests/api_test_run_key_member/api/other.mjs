/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_key_member/api/other.mjs
 *	@Date: 2026-12-27T20:00:00-08:00 (1798430400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:00:00-08:00 (1798430400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that is handed what another module read.
 * @module api_tests/api_test_run_key_member/api/other
 */

const attempt = (work) => {
	try {
		return work();
	} catch (error) {
		return `!${error.code ?? error.name}`;
	}
};

/**
 * Call what is handed over, or its `go`.
 * @param {*} value - The value.
 * @returns {*} The answer.
 */
export function callIt(value) {
	return attempt(() => (typeof value === "function" ? value() : value.go()));
}

/**
 * Read `n` of what is handed over.
 * @param {*} value - The value.
 * @returns {*} The answer.
 */
export function readIt(value) {
	return attempt(() => value.n);
}

/**
 * Call the `sub` of what is handed over.
 * @param {*} value - The value.
 * @returns {*} The answer.
 */
export function deepIt(value) {
	return attempt(() => value.sub());
}

/**
 * The keys of what is handed over.
 * @param {*} value - The value.
 * @returns {*} The answer.
 */
export function keysIt(value) {
	return attempt(() => Object.keys(value));
}
