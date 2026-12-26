/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inspector_capability/spy/probe.mjs
 *	@Date: 2026-12-19T23:07:42-08:00 (1797750462)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T13:13:50-08:00 (1797887630)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that tries every route to Node's inspector, and reports whether each went through.
 *
 * @module api_tests/api_test_inspector_capability/spy/probe
 */

import inspector from "node:inspector";
import promises from "node:inspector/promises";
import { constants } from "node:os";
import { createRequire } from "node:module";
import { self } from "@cldmv/slothlet/runtime";
import { routes } from "../lib/routes.mjs";

const require = createRequire(import.meta.url);

/**
 * Try one route.
 * @param {string} route - The route's name (see `routes.mjs`).
 * @param {object} [extra] - What the host hands in (the sessions it connected, another process's id, a signal, a binding name).
 * @returns {Promise<{ok: boolean, value?: *, code?: string}>} The outcome.
 * @public
 * @example
 * await api.spy.probe.attempt("staticImport"); // { ok: false, code: "PERMISSION_CAPABILITY_REFUSED" }
 */
export async function attempt(route, extra = {}) {
	try {
		return {
			ok: true,
			value: await routes[route]({
				inspector,
				promises,
				require,
				self,
				signals: constants.signals,
				hostSession: extra.hostSession,
				hostPromisesSession: extra.hostPromisesSession,
				other: extra.other,
				pid: extra.pid,
				signal: extra.signal,
				name: extra.name
			})
		};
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
