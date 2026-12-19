/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_clone_nested_proxy/owner/owner.mjs
 *	@Date: 2026-11-30T08:12:55-08:00 (1796055175)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T08:48:04-08:00 (1796057284)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Values another module clones: an object holding a Proxy, a plain object, and an error with a cause.
 * @module api_test_clone_nested_proxy.owner
 */

/** An object holding a Proxy as a member. */
export const box = { inner: new Proxy({ a: 1 }, {}) };

/** A plain object. */
export const plain = { b: 2, list: [1, 2] };

/** An error whose cause is a plain object. */
export const failure = new RangeError("out of range", { cause: { code: 7, list: [1] } });

/** A Proxy two levels down, inside an array. */
export const deep = { a: { list: [new Proxy({ x: 1 }, {})] } };

/** A Map whose value is a Proxy. */
export const mapped = new Map([["k", new Proxy({ y: 1 }, {})]]);

/** An error whose cause is a Proxy. */
export const proxied = new Error("with a proxy", { cause: new Proxy({ c: 1 }, {}) });
