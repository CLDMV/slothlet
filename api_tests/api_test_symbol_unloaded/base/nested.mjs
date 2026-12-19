/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_unloaded/base/nested.mjs
 *	@Date: 2026-12-13T12:49:50-08:00 (1797194990)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T13:15:57-08 (1797196557)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** The traps' calls, in order, as the rows compare them. */
export const log = [];

/** A Proxy the module holds under a named export, whose traps log. */
export const conn = new Proxy(
	{ mark: "inside" },
	{
		get(target, prop, receiver) {
			log.push("get");
			return Reflect.get(target, prop, receiver);
		},
		has(target, prop) {
			log.push("has");
			return Reflect.has(target, prop);
		},
		getOwnPropertyDescriptor(target, prop) {
			log.push("getOwnPropertyDescriptor");
			return Reflect.getOwnPropertyDescriptor(target, prop);
		}
	}
);
