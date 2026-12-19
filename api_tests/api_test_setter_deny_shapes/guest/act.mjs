/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_setter_deny_shapes/guest/act.mjs
 *	@Date: 2026-12-12T07:25:01-08:00 (1797089101)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T07:25:01-08:00 (1797089101)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Writes a member of an object as this module, in the flow it is called in.
 * @module api_tests/api_test_setter_deny_shapes/guest/act
 */

import { self } from "@cldmv/slothlet/runtime";

const FULL = { writable: true, enumerable: true, configurable: true };

const ROUTES = {
	assign: (holder, member) => {
		holder[member] = 5;
	},
	reflect: (holder, member) => {
		if (!Reflect.set(holder, member, 5)) throw new Error("refused");
	},
	define: (holder, member) => {
		Object.defineProperty(holder, member, { value: 5, ...FULL });
	},
	delete: (holder, member) => {
		if (!delete holder[member]) throw new Error("refused");
	}
};

const at = (path) => path.reduce((holder, key) => holder[key], self);

/**
 * Write a member of an object reached through `self`, and read back what it holds.
 * @param {string[]} path - Path of the holder below `self`.
 * @param {string} member - `d`, `sx` or `so`.
 * @param {string} route - `assign`, `reflect`, `define` or `delete`.
 * @returns {string} JSON of the error code (or "ok") and the watched value afterwards ("unreadable" when reading it is refused).
 */
export function act(path, member, route) {
	let code = "ok";
	try {
		ROUTES[route](at(path), member);
	} catch (error) {
		code = error?.code ?? error?.message;
	}
	let after;
	try {
		after = at(path)[member === "d" ? "d" : "store"];
	} catch {
		after = "unreadable";
	}
	return JSON.stringify({ code, after });
}

/**
 * The same, in a run this module opens itself.
 * @param {string[]} path - Path of the holder below `self`.
 * @param {string} member - `d`, `sx` or `so`.
 * @param {string} route - `assign`, `reflect`, `define` or `delete`.
 * @returns {Promise<string>} What `act` answers inside the run.
 */
export async function inRun(path, member, route) {
	return self.slothlet.context.run.self({}, () => act(path, member, route));
}
