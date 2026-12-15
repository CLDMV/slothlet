/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_run/api/m/u.mjs
 *	@Date: 2026-12-13T16:55:00-08:00 (1797209700)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T16:55:00-08:00 (1797209700)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Writes a member of an object reached through `self`, inside a run this module opens itself, and answers
 * the code the write carried.
 * @module api_test_own_proxy_run/api/m/u
 */

import { self } from "@cldmv/slothlet/runtime";

const FULL = { writable: true, enumerable: true, configurable: true };

const ROUTES = {
	assign: (holder, member, value) => {
		holder[member] = value;
	},
	reflect: (holder, member, value) => {
		if (!Reflect.set(holder, member, value)) throw new Error("refused");
	},
	define: (holder, member, value) => {
		Object.defineProperty(holder, member, { value, ...FULL });
	},
	delete: (holder, member) => {
		if (!delete holder[member]) throw new Error("refused");
	},
	prototype: (holder, _member, value) => {
		Object.setPrototypeOf(holder, value);
	}
};

/**
 * Write a member of an object below `self`, in a run this module opens itself, and read back what the write's target
 * holds inside the run: for `sx` and `so` the backing member they write, for the rest the member itself.
 * @param {string[]} path - The path below `self`.
 * @param {string} route - `assign`, `reflect`, `define`, `delete` or `prototype`.
 * @param {string} member - The member (`member` is ignored for `prototype`).
 * @param {*} value - The value, or the prototype for `prototype`.
 * @returns {Promise<string>} JSON of the code the write carried ("ok", or the error's code) and what the target read
 *   back afterwards.
 */
export function inRun(path, route, member, value) {
	return self.slothlet.context.run.self({}, () => {
		const at = path.reduce((holder, key) => holder[key], self);
		let code = "ok";
		try {
			ROUTES[route](at, member, value);
		} catch (error) {
			code = error?.code ?? error?.name ?? error?.message;
		}
		let after;
		try {
			after = at[member === "sx" || member === "so" ? "store" : member];
		} catch {
			after = "unreadable";
		}
		return JSON.stringify({ code, after });
	});
}

export const one = 1;
