/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_way_round_rules/api/reader.mjs
 *	@Date: 2026-12-25T23:11:50-08:00 (1798269110)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T18:17:34-08:00 (1798424254)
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

/** A replacer leaving out each member named `parent`. */
const noParent = (key, value) => (key === "parent" ? undefined : value);

/**
 * The JSON of the value at a path below `things` under a replacer, or the name of what making it threw.
 * @param {string} path - The path below `things`.
 * @param {string[]|null} keys - The members to keep, or null to leave out each `parent`.
 * @returns {string} The JSON, or the name.
 */
export const jsonWith = (path, keys) => {
	try {
		return JSON.stringify(at(path), keys ?? noParent);
	} catch (error) {
		return error?.name ?? "threw";
	}
};

/**
 * How many objects a walk over the value at a path below `things` meets, each counted once, and how many of them show a
 * `secret`. The walk stops at 500.
 * @param {string} path - The path below `things`.
 * @returns {{objects: number, secrets: number}} The counts.
 */
export const walk = (path) => {
	const seen = new Set([at(path)]);
	let secrets = 0;
	for (const value of seen) {
		if (seen.size > 500) break;
		for (const key of Object.keys(value)) {
			if (key === "secret") secrets++;
			else if (value[key] !== null && typeof value[key] === "object") seen.add(value[key]);
		}
	}
	return { objects: seen.size, secrets };
};

/**
 * Set or delete a member of the value at a path below `things`.
 * @param {string} path - The path below `things`.
 * @param {string} name - The member.
 * @param {*} [value] - What to set; left out, the member is deleted.
 * @returns {void}
 */
export const change = (path, name, value) => {
	if (value === undefined) delete at(path)[name];
	else at(path)[name] = value;
};

/** The members a plain copy and the JSON beside it leave out: those that lead back. */
const BACK = ["parent", "up"];

/**
 * A plain copy of a value, made by reading it one member at a time, without its members that lead back or its functions.
 * @param {*} value - The value.
 * @returns {*} The copy.
 */
const copy = (value) =>
	value === null || typeof value !== "object"
		? value
		: Object.fromEntries(
				Object.keys(value)
					.filter((key) => !BACK.includes(key) && typeof value[key] !== "function")
					.map((key) => [key, copy(value[key])])
			);

/**
 * The members at two paths below the value at a path below `things`, once as its JSON shows them and once as plain reads
 * of the same value show them.
 * @param {string} path - The path below `things`.
 * @param {string[]} names - The two members.
 * @returns {{json: object[], read: object[]}} What each way shows.
 */
export const beside = (path, names) => {
	const parsed = JSON.parse(JSON.stringify(at(path), (key, value) => (BACK.includes(key) ? undefined : value)));
	return { json: names.map((name) => parsed[name]), read: names.map((name) => copy(at(path)[name])) };
};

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
 * What lies at a path below the value kept, or the code of what reading it threw.
 * @param {string} path - The path below the value.
 * @returns {*} The value, or the code.
 */
export const keptGet = (path) => {
	try {
		return path.split(".").reduce((node, key) => node[key], kept);
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
};

let result;

/**
 * Keep what `toJSON` gives for the value at a path below `things`.
 * @param {string} path - The path below `things`.
 * @returns {void}
 */
export const make = (path) => {
	result = at(path).toJSON();
};

/**
 * The result kept.
 * @returns {object} The result.
 */
export const give = () => result;

/**
 * The JSON of the result kept, without each `parent`.
 * @returns {string} The JSON.
 */
export const seen = () => JSON.stringify(result, noParent);

/**
 * Hand the result kept to another module.
 * @param {string} other - The module.
 * @returns {string} What that module read.
 */
export const hand = (other) => self[other].look(result);
