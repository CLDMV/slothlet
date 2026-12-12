/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand/lib/caller.mjs
 *	@Date: 2026-11-30T21:17:01-08:00 (1796102221)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T02:17:09-08:00 (1796120229)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a reader or writer module runs: one row's brand call on another module's value, next to the same
 * operation through the value's own member path, each from the same starting state.
 * @module api_tests/api_test_builtin_brand/lib/caller
 */

import { NODE_ROUTE_SKIPS, brandCall, isOpaqueData, isProxyValue, memberCall, outcome, rawCount, takeCallbackSeen } from "./brand-rows.mjs";

/**
 * Build a caller's functions over its `self`.
 * @param {object} self - The module's `self`.
 * @returns {object} `{ brand, construct }`.
 */
export function callerFor(self) {
	/**
	 * The value a row runs on: the owner's node read through `self`, or the value the owner hands over from a call.
	 * @param {object} row - The row.
	 * @param {string} route - `"self"`, `"handed"` or `"frozen"` (a member of the owner's frozen object).
	 * @returns {Promise<object>} The target.
	 */
	async function pick(row, route) {
		if (route === "frozen") return self.owner.frozen[row.kind];
		if (route !== "handed") return self.owner[row.kind];
		if (NODE_ROUTE_SKIPS[`${row.label}.${row.name}`]) return await self.owner.fresh(row.kind);
		return await self.owner.hand(row.kind);
	}

	/**
	 * Run one row: the member path, then the brand call, each after the owner resets the value.
	 * @param {object} row - The row.
	 * @param {string} route - `"self"`, `"handed"` or `"frozen"`.
	 * @param {string} [part] - `"member"` or `"brand"` to run only that half (a run keeps its own copy between them).
	 * @returns {Promise<object>} `{ member, memberState, brand, brandState, callbackRaw, holdsRaw, asIs }`.
	 */
	async function brand(row, route, part) {
		const out = {};
		if (part !== "brand") {
			await self.owner.reset(row.kind);
			const memberTarget = await pick(row, route);
			out.member = await outcome(() => memberCall(row, memberTarget));
			out.memberState = await self.owner.state(row.kind);
		}
		if (part === "member") return out;
		await self.owner.reset(row.kind);
		takeCallbackSeen();
		const target = await pick(row, route);
		const result = await outcome(() => brandCall(row, target));
		// The owner's raw object reaching a callback counts only when the caller doesn't hold it itself.
		const callbackRaw = rawCount(takeCallbackSeen().filter((value) => value !== target));
		const brandState = await self.owner.state(row.kind);
		// Whether the caller holds the owner's object itself, and whether it is of a kind slothlet passes on as it is
		// (see isOpaqueData). Both are told by identity and kind here, inside the caller.
		const holdsRaw = rawCount([target]) === 1;
		return {
			...out,
			brand: result,
			brandState,
			callbackRaw,
			holdsRaw,
			holdsProxy: isProxyValue(target),
			asIs: holdsRaw && isOpaqueData(target)
		};
	}

	return { brand };
}
