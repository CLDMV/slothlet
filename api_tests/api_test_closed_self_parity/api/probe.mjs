/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_closed_self_parity/api/probe.mjs
 *	@Date: 2026-12-24T00:00:00-08:00 (1798099200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T16:47:28-08:00 (1798159648)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export const ready = () => "function";

/**
 * What the closed self lists and describes, as text: every own key, each member's descriptor flags, the three
 * closings, and the `length` and `name` values a function root holds.
 * @returns {object} The state.
 */
export const state = () => {
	const flags = (descriptor) =>
		descriptor === undefined
			? undefined
			: {
					configurable: descriptor.configurable,
					enumerable: descriptor.enumerable,
					writable: descriptor.writable,
					data: "value" in descriptor
				};
	const described = {};
	for (const key of Reflect.ownKeys(self)) described[String(key)] = flags(Object.getOwnPropertyDescriptor(self, key));
	return {
		keys: Reflect.ownKeys(self).map(String).sort(),
		described,
		closings: [Object.isExtensible(self), Object.isSealed(self), Object.isFrozen(self)],
		length: Object.getOwnPropertyDescriptor(self, "length")?.value,
		name: Object.getOwnPropertyDescriptor(self, "name")?.value
	};
};
