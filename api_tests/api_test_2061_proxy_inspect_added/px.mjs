/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2061_proxy_inspect_added/px.mjs
 *	@Date: 2026-12-22T19:37:02-08:00 (1797997022)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T19:38:40-08:00 (1797997120)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// The file's whole value is the Proxy alone: a named export would merge into the node and change the print's
// path, so the trap record lives on globalThis, cleared and read around each print.
const traps = (globalThis.__pxAddedTraps ??= []);

const handler = {};
for (const kind of ["get", "has", "ownKeys", "getOwnPropertyDescriptor", "getPrototypeOf"]) {
	handler[kind] = (...args) => {
		traps.push(kind === "getOwnPropertyDescriptor" ? `gopd:${String(args[1])}` : kind === "get" ? `get:${String(args[1])}` : kind);
		return Reflect[kind](...args);
	};
}

export default new Proxy(
	{
		a: 1,
		b: { c: 2 },
		fn() {
			return "FN";
		}
	},
	handler
);
