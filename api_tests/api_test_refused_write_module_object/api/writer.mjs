/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_refused_write_module_object/api/writer.mjs
 *	@Date: 2026-12-12T09:57:39-08:00 (1797098259)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T09:57:39-08:00 (1797098259)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that writes the `cfg` module's object through `self`.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Pick the object to write.
 * @param {"own"|"nested"} level - The object itself, or the one inside it.
 * @returns {object} The object, through `self`.
 */
function target(level) {
	return level === "nested" ? self.cfg.plain.inner : self.cfg.plain;
}

/**
 * Assign a member.
 * @param {"own"|"nested"} level - Which object.
 * @param {string} key - The member.
 * @param {*} value - The value.
 * @returns {string} `"done"`, or the name of the error the write threw.
 * @example
 * assign("own", "free", 2); // "done"
 */
export function assign(level, key, value) {
	try {
		target(level)[key] = value;
		return "done";
	} catch (error) {
		return error?.name ?? String(error);
	}
}

/**
 * Write a member with `Reflect.set`.
 * @param {"own"|"nested"} level - Which object.
 * @param {string} key - The member.
 * @param {*} value - The value.
 * @returns {boolean} What `Reflect.set` answered.
 * @example
 * reflectSet("own", "free", 2); // true
 */
export function reflectSet(level, key, value) {
	return Reflect.set(target(level), key, value);
}
