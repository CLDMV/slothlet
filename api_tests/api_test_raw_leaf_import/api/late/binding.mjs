/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/late/binding.mjs
 *	@Date: 2026-10-18T00:41:03-07:00 (1792309263)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T09:00:18-07:00 (1792339218)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf assigning a function to an exported `let` after it has loaded (#626).
 * @module api_test_raw_leaf_import.late.binding
 */

/**
 * Holds {@link secretLate} once armed.
 * @type {Function|undefined}
 */
export let later;

/**
 * The guarded operation.
 * @returns {string} "late".
 */
export function secretLate() {
	return "late";
}

/**
 * Assign the guarded function now.
 * @returns {string} "armed".
 */
export function arm() {
	later = secretLate;
	return "armed";
}

/**
 * Assign the guarded function on a later turn.
 * @returns {string} "arming".
 */
export function armAsync() {
	later = undefined;
	setTimeout(() => {
		later = secretLate;
	}, 0);
	return "arming";
}

/**
 * A client set up by {@link init}.
 * @type {{name: string}|undefined}
 */
export let client;

/**
 * Set up the client on a later turn.
 * @returns {Promise<string>} "ready".
 */
export async function init() {
	await null;
	client = { name: "client" };
	return "ready";
}

/**
 * Set by {@link Maker}'s constructor.
 * @type {string|undefined}
 */
export let built;

/**
 * A class whose construction sets {@link built}.
 */
export class Maker {
	constructor() {
		built = "made";
	}
}
