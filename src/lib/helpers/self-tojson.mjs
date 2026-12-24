/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/self-tojson.mjs
 *	@Date: 2026-12-24T12:54:11-08:00 (1798145651)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T13:06:53-08:00 (1798146413)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The `self` proxies a `toJSON` of theirs may be grabbed from, across the runtime layers: the view
 * route over a snapshot decides members by the api's rules, so it is taken only for a `self` proxy — a `toJSON`
 * attached elsewhere serializes what it stands on as plain data. Every layer registers the forms it hands out here,
 * so one answer serves them all.
 * @module @cldmv/slothlet/helpers/self-tojson
 * @internal
 */
import { WeakSet, WeakSetMethods } from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
checkFrameworkScript();

/**
 * The `self` proxies registered so far, by the proxy itself.
 * @type {WeakSet<object>}
 * @private
 */
const SELF_TOJSON_PROXIES = new WeakSet();

/**
 * Record a `self` proxy as one a `toJSON` of its may be grabbed from.
 * @param {object} proxy - The `self` proxy.
 * @returns {void}
 * @internal
 */
export function selfToJSONProxy(proxy) {
	WeakSetMethods.add(SELF_TOJSON_PROXIES, proxy);
}

/**
 * Whether the value is a `self` proxy a `toJSON` of its may be grabbed from.
 * @param {*} value - The value.
 * @returns {boolean} True when it is one.
 * @internal
 */
export function isSelfToJSONProxy(value) {
	return WeakSetMethods.has(SELF_TOJSON_PROXIES, value);
}
