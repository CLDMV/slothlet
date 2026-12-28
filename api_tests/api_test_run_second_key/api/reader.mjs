/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_second_key/api/reader.mjs
 *	@Date: 2026-12-27T15:33:05-08:00 (1798414385)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:33:05-08:00 (1798414385)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that changes and reads what the run holds under a key, through `self`, as the rules allow it.

/**
 * @fileoverview A module that reads what a second key holds, through `self`, after a change made at the node's own path.
 * @module api_tests/api_test_run_second_key/api/reader
 */
import { self } from "@cldmv/slothlet/runtime";

const attempt = (call) => {
	try {
		const got = call();
		return got === undefined ? "nothing" : got;
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
};
const show = (value) => attempt(() => JSON.stringify(typeof value === "function" ? { ...value } : value));

// What a change at the node's own path does before the key `x` is read.
const CHANGES = {
	reflect: () => {},
	add: (own) => void (own.m = 1),
	define: (own) => void Object.defineProperty(own, "d", { value: 3, writable: true, enumerable: true, configurable: true }),
	proto: (own) => void Object.setPrototypeOf(own, { given: 1 }),
	delete: (own, first) => void delete own[first]
};

/**
 * Change the node through its own path, then read it through the key `x`.
 * @param {string} change - The change.
 * @param {string} leaf - The node's name below `data`.
 * @returns {Array} What the change answered, then what each read of the key answers.
 */
export function look(change, leaf) {
	const first = leaf === "arr" ? 0 : "n";
	const at = () => self.x;
	return [
		attempt(() => void CHANGES[change](self.data[leaf], first)),
		attempt(() => String(Object.keys(at()))),
		attempt(() => first in at()),
		show(at()),
		attempt(() => show({ ...at() })),
		attempt(() => show(Object.getOwnPropertyDescriptor(at(), first) ?? "none")),
		attempt(() => at()[first]),
		attempt(() => at().m),
		attempt(() => at().d),
		attempt(() => at().given),
		attempt(() => at().absent)
	];
}
