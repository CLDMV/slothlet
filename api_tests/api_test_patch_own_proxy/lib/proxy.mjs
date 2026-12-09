/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_patch_own_proxy/lib/proxy.mjs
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

/**
 * @fileoverview The module-owned Proxy the fixture exports four ways, and the log of the reads its traps have
 * seen — kept on the global, so every evaluation of the module in the process records into one list and a row
 * can tell discovery's reads from any load's (#1250 review).
 * @module api_tests/api_test_patch_own_proxy/lib/proxy
 */

/** The reads the fixture's Proxies have recorded, shared by every evaluation of the module. @type {string[]} */
const reads = Array.isArray(globalThis.__patchOwnProxyReads) ? globalThis.__patchOwnProxyReads : (globalThis.__patchOwnProxyReads = []);

/**
 * A Proxy the module makes, over a function so `prototype` is a read discovery would make if it read one. Every
 * read through it is recorded.
 * @returns {Proxy<object>} The Proxy.
 */
export function makeProxy() {
	return new Proxy(function gated() {}, {
		get(target, prop) {
			reads.push(String(prop));
			return target[prop];
		}
	});
}
