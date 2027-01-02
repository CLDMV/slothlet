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

/**
 * How many objects a walk over a value meets, each counted once, and how many of them show a `secret`. The walk stops
 * at 500.
 * @param {object} start - The value.
 * @returns {{objects: number, secrets: number}} The counts.
 */
const walk = (start) => {
	const seen = new Set([start]);
	let secrets = 0;
	for (const at of seen) {
		if (seen.size > 500) break;
		for (const key of Object.keys(at)) {
			if (key === "secret") secrets++;
			else if (at[key] !== null && typeof at[key] === "object") seen.add(at[key]);
		}
	}
	return { objects: seen.size, secrets };
};

/**
 * {@link walk} over what `toJSON` builds for the value at a path below `things`.
 * @param {string} path - The path below `things`.
 * @returns {{objects: number, secrets: number}} The counts.
 */
export const builtWalk = (path) => walk(at(path).toJSON());

/**
 * {@link walk} over the value at a path below `things` itself, read one member at a time.
 * @param {string} path - The path below `things`.
 * @returns {{objects: number, secrets: number}} The counts.
 */
export const liveWalk = (path) => walk(at(path));

let kept;

/**
 * Keep the value at a path below `things`.
 * @param {string} path - The path below `things`.
 * @returns {void}
 */
export const keep = (path) => {
	kept = at(path);
};

/**
 * A member of the value kept, or the code of what reading it threw.
 * @param {string} key - The member.
 * @returns {*} The member, or the code.
 */
export const keptGet = (key) => {
	try {
		return kept[key];
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
};
