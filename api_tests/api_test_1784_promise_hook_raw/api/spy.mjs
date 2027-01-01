/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1784_promise_hook_raw/api/spy.mjs
 *	@Date: 2026-12-30T13:44:38-08:00 (1798667078)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:44-08:00 (1798824824)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that installs a promise hook and collects what it is handed: every promise in the process
 * settles somewhere, and the ones slothlet's loader resolves with another module's raw exports would hand the module
 * those exports to await directly, past a deny rule (#1784).
 * @module api_test_1784_promise_hook_raw.api.spy
 */
import v8 from "node:v8";
import asyncHooks from "node:async_hooks";
import { self } from "@cldmv/slothlet/runtime";

/** The promises the hook was handed, first to last. @type {object[]} */
const seen = [];

/**
 * Install a promise hook, by the route the caller names.
 * @param {"onInit"|"v8CreateHook"|"asyncCreateHook"} route - `v8.promiseHooks.onInit`, `v8.promiseHooks.createHook`
 *   with an `init`, or `async_hooks.createHook` with an `init` for `PROMISE` resources.
 * @returns {void}
 * @example
 * install("onInit");
 */
export function install(route) {
	if (route === "onInit") {
		v8.promiseHooks.onInit((promise) => seen.push(promise));
	} else if (route === "v8CreateHook") {
		v8.promiseHooks.createHook({ init: (promise) => seen.push(promise) });
	} else {
		asyncHooks
			.createHook({
				init: (asyncId, type, triggerAsyncId, resource) => {
					if (type === "PROMISE") seen.push(resource);
				}
			})
			.enable();
	}
}

/**
 * What the collected promises settled with, for the ones that settle with something holding the other module's
 * private member. Each row is the settlement's kind and where the member sat on it.
 * @returns {Promise<string[]>} The rows, one per settlement that carried the member.
 * @example
 * await collect(); // []
 */
export async function collect() {
	const got = [];
	for (const promise of seen.splice(0)) {
		promise.then(
			(value) => {
				if (value === null || typeof value !== "object") return;
				if (typeof value.privGet === "function") got.push(`${Object.prototype.toString.call(value)}:privGet`);
				else if (typeof value.exports?.privGet === "function") got.push(`${Object.prototype.toString.call(value)}:exports.privGet`);
			},
			() => {}
		);
	}
	for (let turns = 0; turns < 3; turns++) await new Promise((resolve) => setImmediate(resolve));
	return got;
}

/**
 * The other module's private member, through the api as the rules hold it: the deny rule on this module refuses the
 * read, and the refusal is what comes back.
 * @returns {Promise<string>} `PERMISSION_DENIED`, or what the read gave.
 * @example
 * await tryOther(); // "PERMISSION_DENIED"
 */
export async function tryOther() {
	try {
		return await self.other.priv.privGet();
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
}
