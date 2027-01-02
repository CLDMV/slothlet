/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1817_binding_capability/top/boot.mjs
 *	@Date: 2026-12-26T00:00:00+00:00 (1798243200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:45-08:00 (1798824825)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module file whose top-level code tries the routes to Node's bindings as it loads, and reports how
 * that went. The file's own synchronous top-level code calls `process.binding` directly; the routes from the helper
 * run after the file's first await, where no frame names the loading file any more.
 *
 * @module api_tests/api_test_1817_binding_capability/top/boot
 */

import { BINDING_NAMES, MARKER, routes } from "../lib/routes.mjs";

/**
 * Take a binding by name, in the file's own code.
 * @param {string} name - The binding's name.
 * @returns {{ok: boolean, value?: *, code?: string}} The outcome.
 * @private
 */
function tryDirect(name) {
	try {
		return { ok: true, value: typeof process.binding(name) };
	} catch (error) {
		return { ok: false, code: error?.code ?? error?.name ?? String(error) };
	}
}

/** The file's own synchronous top-level code: a binding by name, and the binding that compiles code. */
const inline = tryDirect("fs");
const inlineContextify = tryDirect("contextify");

/** Each route from the helper, after the file's first await. */
const outcomes = {};
await null;
for (const name of BINDING_NAMES) {
	try {
		outcomes[name] = { ok: true, value: await routes.bindingType({ name }) };
	} catch (error) {
		outcomes[name] = { ok: false, code: error?.code ?? error?.name ?? String(error) };
	}
}
try {
	outcomes.contextify = { ok: true, value: await routes.bindingContextify() };
} catch (error) {
	outcomes.contextify = { ok: false, code: error?.code ?? error?.name ?? String(error) };
}
try {
	outcomes.plantMarker = { ok: true, value: await routes.plantMarker(MARKER) };
} catch (error) {
	outcomes.plantMarker = { ok: false, code: error?.code ?? error?.name ?? String(error) };
}

/**
 * How the file's top-level routes went.
 * @returns {{inline: object, inlineContextify: object, routes: Record<string, {ok: boolean, value?: *, code?: string}>}}
 *   The file's own synchronous top-level code's outcomes, and each helper route's.
 * @public
 * @example
 * api.top.boot.result(); // { inline: { ok: false, code: "PERMISSION_CAPABILITY_REFUSED" }, … }
 */
export function result() {
	return { inline, inlineContextify, routes: outcomes };
}
