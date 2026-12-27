/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1817_binding_capability/spy/probe.mjs
 *	@Date: 2026-12-26T00:00:00+00:00 (1798243200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T19:31:13-08:00 (1798342273)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that tries the routes to Node's bindings, and reports whether each went through.
 *
 * @module api_tests/api_test_1817_binding_capability/spy/probe
 */

import { self } from "@cldmv/slothlet/runtime";
import { routes } from "../lib/routes.mjs";

/**
 * Try one route.
 * @param {string} route - The route's name (see `routes.mjs`).
 * @param {object} [extra] - What the host hands in (a binding name, the marker's key).
 * @returns {Promise<{ok: boolean, value?: *, code?: string}>} The outcome.
 * @public
 * @example
 * await api.spy.probe.attempt("bindingType", { name: "fs" }); // { ok: false, code: "PERMISSION_CAPABILITY_REFUSED" }
 */
export async function attempt(route, extra = {}) {
	try {
		return { ok: true, value: await routes[route]({ ...extra }) };
	} catch (error) {
		return { ok: false, code: error?.code ?? error?.name ?? String(error) };
	}
}

/**
 * Whether module code reaches the denied leaf directly.
 * @returns {Promise<{ok: boolean, value?: *, code?: string}>} The outcome.
 * @public
 * @example
 * await api.spy.probe.direct(); // { ok: false, code: "PERMISSION_DENIED" }
 */
export async function direct() {
	try {
		return { ok: true, value: await self.vault.read() };
	} catch (error) {
		return { ok: false, code: error?.code ?? String(error) };
	}
}
