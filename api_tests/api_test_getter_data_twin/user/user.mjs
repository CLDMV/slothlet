/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_data_twin/user/user.mjs
 *	@Date: 2026-12-19T13:34:00-08:00 (1797716040)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:59:49-08:00 (1797717589)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the rules name: it runs the same operations through the data twin and the getter twin and
 * reports what each answered.
 * @module api_tests/api_test_getter_data_twin/user/user
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run an operation, reporting what it gave or threw.
 * @param {Function} operation - The operation.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
const attempt = (operation) => {
	try {
		return { value: operation() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/**
 * The operations run through one twin, by name.
 * @param {string} key - The twin's key on `ns`: `d` or `n`.
 * @returns {Record<string, Function>} The operations.
 */
const operations = (key) => ({
	readItself: () => typeof self.ns[key],
	readS: () => self.ns[key].s,
	callFn: () => self.ns[key].fn(),
	readInnerT: () => self.ns[key].inner.t,
	callInnerG: () => self.ns[key].inner.g(),
	keys: () => Object.keys(self.ns[key]).join(","),
	has: () => "s" in self.ns[key],
	serialize: () => JSON.stringify(self.ns[key]),
	writeS: () => {
		self.ns[key].s = "changed";
		return self.ns[key].s;
	},
	writeInnerT: () => {
		self.ns[key].inner.t = "changed";
		return self.ns[key].inner.t;
	},
	deleteS: () => delete self.ns[key].s
});

/**
 * Run every operation through one twin.
 * @param {string} key - The twin's key on `ns`: `d` or `n`.
 * @returns {Record<string, {value?: unknown, error?: string}>} What each operation answered.
 */
export const probe = (key) => {
	const out = {};
	const list = operations(key);
	for (const name of Object.keys(list)) out[name] = attempt(list[name]);
	return out;
};
