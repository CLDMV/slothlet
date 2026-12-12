/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1121/maker/m.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:28:31-08:00 (1796545711)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The maker: constructs through the class's own file and round-trips the instance through it (#1121).
 * @module api_test_1121.maker.m
 * @memberof module:api_test_1121
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Make an instance through the victim's class, hand it to the victim's `echo`, and report whether the value that
 * comes back is the same object plain JavaScript would give back. The construction is awaited because a lazy node's
 * `new` answers once its module has loaded (a promise in lazy mode, the instance itself in eager mode).
 * @returns {Promise<boolean>} True when the round trip hands back the very instance that was handed in.
 */
export async function roundTrip() {
	const x = await new self.victim.v.Account();
	return (await self.victim.v.echo(x)) === x;
}

/**
 * Have the class's own file make a fresh instance and hand it back, for the contrast that an instance the caller did
 * not hand in still comes back with its context-preserving wrapper (#328).
 * @returns {Promise<object>} An instance the maker did not make and did not hand in.
 */
export async function carry() {
	return self.victim.v.make();
}
