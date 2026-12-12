/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inherited_receiver/api/heir.mjs
 *	@Date: 2026-12-11T10:10:00+00:00 (1796983800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T02:10:00-08:00 (1796983800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that makes an object inheriting from a node it reads through `self` (#1278), and reads and
 * writes through that object as plain JS does.
 * @module api_test_inherited_receiver.api.heir
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Write a member through an object that inherits from `self.data.obj`.
 * @param {number} value - The value written.
 * @returns {Array<*>} Whether the heir holds the member, what it holds, and what the node holds.
 */
export function write(value) {
	const heir = Object.create(self.data.obj);
	heir.x = value;
	return [Object.hasOwn(heir, "x"), heir.x, self.data.obj.x];
}

/**
 * Run the node's setter through an object that inherits from `self.data.obj`.
 * @param {number} value - The value written.
 * @returns {Array<*>} Whether the heir holds the member, what it holds, and what the node holds.
 */
export function setter(value) {
	const heir = Object.create(self.data.obj);
	heir.sx = value;
	return [Object.hasOwn(heir, "x"), heir.x, self.data.obj.x];
}

/**
 * Read the node's getter through an object that inherits from `self.data.obj` and holds a member of its own.
 * @param {number} value - The heir's own member.
 * @returns {*} What the getter answers.
 */
export function getter(value) {
	const heir = Object.create(self.data.obj);
	Object.defineProperty(heir, "x", { __proto__: null, value, writable: true, enumerable: true, configurable: true });
	return heir.gx;
}
