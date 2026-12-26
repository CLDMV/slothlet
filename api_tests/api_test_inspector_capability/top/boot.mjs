/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inspector_capability/top/boot.mjs
 *	@Date: 2026-12-19T23:08:00-08:00 (1797750480)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T02:27:58-08:00 (1797762478)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module file whose top-level code tries the routes to Node's inspector as it loads, and reports how
 * that went.
 *
 * @module api_tests/api_test_inspector_capability/top/boot
 */

import inspector from "node:inspector";
import promises from "node:inspector/promises";
import { constants } from "node:os";
import { createRequire } from "node:module";
import { self } from "@cldmv/slothlet/runtime";
import { routes } from "../lib/routes.mjs";

const require = createRequire(import.meta.url);

/** The routes tried as the file loads. */
const TOP_ROUTES = [
	"esmImport",
	"staticImport",
	"requirePrefixed",
	"requireBare",
	"promises",
	"connectToMainThread",
	"open",
	"url",
	"binding",
	"debugProcess",
	"killUsr1",
	"killUsr1Number",
	"killGroupUsr1",
	"killArrayPid",
	"killObjectPid",
	"killNumberPid",
	"killObjectSignal",
	"killStringSignal",
	"underscoreKill",
	"underscoreKillGroup",
	"bindingArray",
	"bindingObject",
	"bindingString",
	"debugProcessString",
	"debugProcessUndefined",
	"underscoreKillObjectPid",
	"bindingContextifyArray",
	"bindingContextifyObject",
	"bindingContextifyString"
];

/**
 * The file's own synchronous top-level code, before its first await: a session connected and posted to here.
 * @returns {{ok: boolean, value?: *, code?: string}} The outcome.
 * @private
 */
function inlineSession() {
	try {
		const session = new inspector.Session();
		session.connect();
		let value;
		session.post("Runtime.evaluate", { expression: "1 + 1", returnByValue: true }, (error, answer) => {
			value = error ? String(error) : answer.result.value;
		});
		session.disconnect();
		return { ok: true, value };
	} catch (error) {
		return { ok: false, code: error?.code ?? String(error) };
	}
}

const inline = inlineSession();
const outcomes = {};
for (const route of TOP_ROUTES) {
	try {
		outcomes[route] = { ok: true, value: await routes[route]({ inspector, promises, require, self, signals: constants.signals }) };
	} catch (error) {
		outcomes[route] = { ok: false, code: error?.code ?? error?.name ?? String(error) };
	}
}

/**
 * How the file's top-level routes went.
 * @returns {{inline: object, routes: Record<string, {ok: boolean, value?: *, code?: string}>}} The file's own session's
 *   outcome, and each route's.
 * @public
 * @example
 * api.top.boot.result(); // { inline: { ok: false, code: "PERMISSION_CAPABILITY_REFUSED" }, routes: { … } }
 */
export function result() {
	return { inline, routes: outcomes };
}
