/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_patch_own_proxy/api/leaf.mjs
 *	@Date: 2026-12-09T04:16:45-08:00 (1796818605)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T12:40:27-08:00 (1796848827)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A leaf module's own Proxy, exported as a named member. @type {Proxy<object>} */
export const gated = makeProxy();

/** The reads the fixture's Proxies have recorded, from the log the module keeps on the global. @returns {string[]} The reads. */
export function readsOf() {
	return Array.isArray(globalThis.__patchOwnProxyReads) ? [...globalThis.__patchOwnProxyReads] : [];
}

import { makeProxy } from "../lib/proxy.mjs";

/** Stores the module's own Proxy on the global, as an app handing one out would. */
export function storeOwn() {
	globalThis.keep = gated;
}

/** What the module's globalThis answers for the log key and an unknown key. @returns {string[]} The answers. */
export function probeGlobal() {
	return [
		typeof globalThis.__patchOwnProxyReads,
		String(globalThis.__patchOwnProxyReads === undefined),
		typeof globalThis.someUnknownKey123
	];
}
