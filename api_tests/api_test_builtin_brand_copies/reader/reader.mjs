/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand_copies/reader/reader.mjs
 *	@Date: 2026-11-30T21:15:03-08:00 (1796102103)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:33:27-08:00 (1796103207)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Reader module of the copies fixture: reads and writes the owner's data through `self`, with no write rule.
 * @module api_test_builtin_brand_copies/reader/reader
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a step and report its value or the code of what it threw.
 * @param {Function} step - The step.
 * @returns {{value?: *, error?: string}} The outcome.
 */
function attempt(step) {
	try {
		return { value: step() };
	} catch (error) {
		return { error: error?.code ?? error?.name ?? String(error) };
	}
}

/**
 * Write the owner's map through the node's own member.
 * @returns {{value?: *, error?: string}} The outcome.
 */
export function ownSet() {
	return attempt(() => {
		self.owner.map.set("a", 2);
		return "written";
	});
}

/**
 * Write the owner's map through the language's `Map.prototype.set`.
 * @returns {{value?: *, error?: string}} The outcome.
 */
export function brandSet() {
	return attempt(() => {
		Map.prototype.set.call(self.owner.map, "a", 2);
		return "written";
	});
}

/**
 * Read the owner's map through the language's `Map.prototype.get`.
 * @returns {{value?: *, error?: string}} The outcome.
 */
export function brandGet() {
	return attempt(() => Map.prototype.get.call(self.owner.map, "a"));
}

/**
 * Read the owner's map through the node's own member.
 * @returns {{value?: *, error?: string}} The outcome.
 */
export function memberGet() {
	return attempt(() => self.owner.map.get("a"));
}

/**
 * Walk the map the owner hands out with its own `forEach`.
 * @returns {{value?: *, error?: string}} The outcome: the entries seen.
 */
export function crossForEach() {
	return attempt(() => {
		const seen = [];
		self.owner.hand().forEach((value, key) => seen.push([key, value]));
		return seen;
	});
}
