/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_proxy_listing/api/other/other.mjs
 *	@Date: 2026-12-27T19:39:09-08:00 (1798429149)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T19:39:09-08:00 (1798429149)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A caller that lists and reads an object of the instance through its own `self`.
 * @module api_tests/api_test_run_proxy_listing/api/other
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Walk a dotted path of the instance through this module's own `self`.
 * @param {string} dotted - The path.
 * @returns {*} The value at the path.
 */
function walk(dotted) {
	let at = self;
	for (const key of dotted.split(".")) at = at[key];
	return at;
}

/**
 * Every way of listing and reading the object at a path, and one member of it. Listings are put in one order.
 * @param {string} at - The object's dotted path.
 * @param {string} member - The member asked about.
 * @returns {string} The answers by name, as JSON; an operation that threw answers its error code.
 */
export function observe(at, member) {
	const seen = {};
	const tried = (name, operation) => {
		try {
			seen[name] = operation();
		} catch (error) {
			seen[name] = error?.code ?? error?.name ?? String(error);
		}
	};
	tried("keys", () => Object.keys(walk(at)).sort());
	tried("json", () => JSON.stringify(walk(at)) ?? "no text");
	tried("spread", () => Object.keys({ ...walk(at) }).sort());
	tried("entries", () =>
		Object.entries(walk(at))
			.map(([key]) => key)
			.sort()
	);
	tried("for in", () => {
		const names = [];
		for (const key in walk(at)) names.push(key);
		return names.sort();
	});
	tried("in", () => member in walk(at));
	tried("descriptor", () => {
		const described = Object.getOwnPropertyDescriptor(walk(at), member);
		return described === undefined ? "absent" : [described.enumerable, typeof described.value];
	});
	tried("member", () => typeof walk(at)[member]);
	tried("below", () => walk(`${at}.${member}.x`) ?? "undefined");
	return JSON.stringify(seen);
}

/**
 * Answer that the module is loaded.
 * @returns {boolean} True.
 */
export function ready() {
	return true;
}
