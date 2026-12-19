/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_private_own_members/api/m/def.mjs
 *	@Date: 2026-12-14T01:18:48-08:00 (1797239928)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T01:26:35-08:00 (1797240395)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module whose default export is a Proxy over a data object that holds a private member (`_v`), with named exports
 * beside it that read, write and reshape the object through `self`.
 * @module api_test_private_own_members.api.m.def
 */
import { self } from "@cldmv/slothlet/runtime";

const target = {
	n: 0,
	_v: 0,
	set put(value) {
		this._v = value;
	},
	get v() {
		return this._v;
	}
};

export default new Proxy(target, {});

/**
 * Write a public member of the module's own node.
 * @param {number} value - The value.
 * @returns {number} What the member holds after.
 */
export function ownN(value) {
	self.m.def.n = value;
	return self.m.def.n;
}

/**
 * Read the module's own private member through its node.
 * @returns {number} The private member.
 */
export function ownV() {
	return self.m.def._v;
}

/**
 * Change the prototype of the module's own node.
 * @param {object} proto - The prototype.
 * @returns {boolean} Whether it was set.
 */
export function ownProto(proto) {
	Object.setPrototypeOf(self.m.def, proto);
	return true;
}
