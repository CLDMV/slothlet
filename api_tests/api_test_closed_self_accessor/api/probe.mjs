/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_closed_self_accessor/api/probe.mjs
 *	@Date: 2026-12-24T12:37:39-08:00 (1798144659)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T12:39:58-08:00 (1798144798)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export const ready = () => "function";

/**
 * The getter the closed self's description of the accessor holds, as text: the stand-in the copy stood in is not
 * the host's own half, and text is what compares without handing a function through the api.
 * @returns {string|null} The half's source, or null when no accessor is described.
 */
export const accHalf = () => {
	const held = Object.getOwnPropertyDescriptor(self, "acc");
	return held && "get" in held ? String(held.get) : null;
};

/**
 * What a read of the accessor gives this reader: its value, or the kind of refusal it threw.
 * @returns {{value: *}|{threw: string}} The outcome.
 */
export const accRead = () => {
	try {
		return { value: self.acc };
	} catch (error) {
		return { threw: error?.code ?? error?.name };
	}
};

/**
 * Delete a member of the root through the closed self, and what the closed self holds after.
 * @param {string} prop - The member.
 * @returns {{done: boolean, keys: Array<string>, has: boolean}} What the delete gave.
 */
export const drop = (prop) => {
	const done = Reflect.deleteProperty(self, prop);
	return { done, keys: Reflect.ownKeys(self).map(String).sort(), has: prop in self };
};
