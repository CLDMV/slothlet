/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_way_round_rules/api/reader.mjs
 *	@Date: 2026-12-25T23:11:50-08:00 (1798269110)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T01:55:23-08:00 (1798278923)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export const read = () => self.things.b.small.self.f1;

/** The value at a path below `things`, read one member at a time. */
const at = (path) => path.split(".").reduce((node, key) => node[key], self.things);

/**
 * The value at a path below `things`, or the code of what reading it threw.
 * @param {string} path - The path below `things`.
 * @returns {*} The value, or the code.
 */
export const get = (path) => {
	try {
		return at(path);
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
};

/**
 * What the member the way round hands out for `child` is, as the reader sees it: the kind of the value.
 * @returns {string} The kind.
 */
export const childKind = () => typeof at("b.small.self.child");

/**
 * What lies beneath the member the way round hands out for `child`, read through the handed value, or the code of what
 * reading it threw.
 * @returns {*} What `v` answers there, or the code.
 */
export const childBeneath = () => {
	try {
		return at("b.small.self.child").v;
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
};

/**
 * The JSON of the value at a path below `things`, or the name of what making it threw.
 * @param {string} path - The path below `things`.
 * @returns {string} The JSON, or the name.
 */
export const json = (path) => {
	try {
		return JSON.stringify(at(path));
	} catch (error) {
		return error?.name ?? "threw";
	}
};

/**
 * Whether the values at two paths below `things` are one value, as the reader sees them.
 * @param {string} a - A path below `things`.
 * @param {string} b - Another.
 * @returns {boolean} Whether they are.
 */
export const same = (a, b) => at(a) === at(b);

/**
 * What `toJSON` builds for the value at a path below `things`: its keys, and whether its `self` is the result itself.
 * @param {string} path - The path below `things`.
 * @returns {{keys: string, ring: boolean}} What was built.
 */
export const built = (path) => {
	const result = at(path).toJSON();
	return { keys: Object.keys(result).join(), ring: result.self === result };
};
