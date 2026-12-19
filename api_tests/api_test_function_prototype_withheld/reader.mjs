/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_function_prototype_withheld/reader.mjs
 *	@Date: 2026-12-19T06:06:50-08:00 (1797689210)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T06:14:57-08:00 (1797689697)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that describes, reads and deletes the own `prototype` of the api root, or of the same folder
 * mounted at a path, and reports what each answered.
 * @module api_test_function_prototype_withheld.reader
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * What an attempt answered: its value, or `"threw:<code>"`.
 * @param {function(): *} attempt - The attempt.
 * @returns {*} The outcome.
 */
function outcome(attempt) {
	try {
		return attempt();
	} catch (error) {
		return `threw:${error?.code ?? error?.name}`;
	}
}

/**
 * Describe the node's own `prototype`, as plain data.
 * @function describe
 * @memberof module:api_test_function_prototype_withheld.reader
 * @param {string} at - `""` for the api root, or the mount's key.
 * @returns {object|string} The descriptor's attributes, `"none"` when there is none, or `"threw:<code>"`.
 * @example
 * api.reader.describe(""); // { hasValue: true, value: "undefined", writable: true, enumerable: false, configurable: false }
 */
export function describe(at) {
	const node = at === "" ? self : self[at];
	return outcome(() => {
		const descriptor = Object.getOwnPropertyDescriptor(node, "prototype");
		if (!descriptor) return "none";
		return {
			keys: Object.keys(descriptor).sort(),
			value: descriptor.value === undefined ? "undefined" : typeof descriptor.value,
			writable: descriptor.writable,
			enumerable: descriptor.enumerable,
			configurable: descriptor.configurable
		};
	});
}

/**
 * Read the node's own `prototype`.
 * @function read
 * @memberof module:api_test_function_prototype_withheld.reader
 * @param {string} at - `""` for the api root, or the mount's key.
 * @returns {string} `typeof` the value, or `"threw:<code>"`.
 * @example
 * api.reader.read(""); // "threw:PERMISSION_DENIED"
 */
export function read(at) {
	const node = at === "" ? self : self[at];
	return outcome(() => typeof node.prototype);
}

/**
 * Delete the node's own `prototype`, and report whether the node still holds it.
 * @function remove
 * @memberof module:api_test_function_prototype_withheld.reader
 * @param {string} at - `""` for the api root, or the mount's key.
 * @returns {{deleted: *, held: *}} What the deletion answered, and whether the member is still there.
 * @example
 * api.reader.remove(""); // { deleted: "threw:…", held: true }
 */
export function remove(at) {
	const node = at === "" ? self : self[at];
	const deleted = outcome(() => delete node.prototype);
	return { deleted, held: outcome(() => Object.hasOwn(node, "prototype")) };
}
