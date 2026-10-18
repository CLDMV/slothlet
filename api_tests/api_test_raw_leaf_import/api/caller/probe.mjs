/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/caller/probe.mjs
 *	@Date: 2026-10-17T21:13:05-07:00 (1792296785)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:16:47-07:00 (1792304207)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf that imports another leaf's file raw, and tries every way of handing the raw function on (#626).
 * @module api_test_raw_leaf_import.caller.probe
 */
import { self } from "@cldmv/slothlet/runtime";
import { useSecret, run, count, LIMIT, Vault, client, steps, handler } from "../callee/ops.mjs";
import store from "../callee/store.mjs";
import { bump } from "../../lib/shared.mjs";
import * as relay from "../../lib/relay.mjs";
import vault, { open } from "../legacy/vault.cjs";

/**
 * Call the guarded function through `self`, the sanctioned route.
 * @returns {Promise<string>} The secret.
 */
export async function viaSelf() {
	return await self.callee.ops.useSecret();
}

/**
 * Call the raw import directly.
 * @returns {Promise<string>} The secret.
 */
export async function direct() {
	return await useSecret();
}

/**
 * Hand the raw import to the callee's own leaf, which runs it with the callee's rights.
 * @returns {Promise<string>} The secret.
 */
export async function handoff() {
	return await self.callee.ops.run(useSecret);
}

/**
 * Hand over a bound copy of the raw import.
 * @returns {Promise<string>} The secret.
 */
export async function bound() {
	return await self.callee.ops.run(useSecret.bind(null));
}

/**
 * Call a bound copy directly.
 * @returns {Promise<string>} The secret.
 */
export async function boundDirect() {
	return await useSecret.bind(null)();
}

/**
 * Hand the raw import over behind a getter.
 * @returns {Promise<string>} The secret.
 */
export async function getter() {
	return await self.callee.ops.runGetter({
		get fn() {
			return useSecret;
		}
	});
}

/**
 * Hand the raw import over behind a Proxy.
 * @returns {Promise<string>} The secret.
 */
export async function proxied() {
	return await self.callee.ops.run(new Proxy(useSecret, {}));
}

/**
 * Call a function of a default-object export.
 * @returns {Promise<string>} The key.
 */
export async function defaultObject() {
	return await store.readKey();
}

/**
 * Call a raw-imported function this leaf is allowed to call.
 * @returns {Promise<string>} "ran".
 */
export async function allowed() {
	return await run(() => "ran");
}

/**
 * Construct a raw-imported class this leaf may not construct.
 * @returns {Promise<string>} The vault's label.
 */
export async function construct() {
	return (await new Vault("v")).label;
}

/**
 * Read the callee's live `count` binding and its constant.
 * @returns {{count: number, limit: number}} The values.
 */
export function readState() {
	return { count, limit: LIMIT };
}

/**
 * Bump the helper shared with the callee.
 * @returns {number} The helper's value.
 */
export function bumpShared() {
	return bump();
}

/**
 * Call the guarded function through a helper that imports it.
 * @returns {Promise<string>} The secret.
 */
export async function viaRelay() {
	return await relay.call();
}

/**
 * Hand the helper's copy of the guarded function to the callee.
 * @returns {Promise<string>} The secret.
 */
export async function relayHandoff() {
	return await self.callee.ops.run(relay.fn);
}

/**
 * Call a raw-imported CommonJS leaf's guarded function, through its default export and its named one.
 * @returns {Promise<Array<string>>} The secrets.
 */
export async function commonJS() {
	return [await vault.secret()];
}

/**
 * Call a raw-imported CommonJS leaf's open function.
 * @returns {Promise<string>} "open".
 */
export async function commonJSAllowed() {
	return await open();
}

/**
 * Hand the raw import out to whoever called this leaf — the host, in the test.
 * @returns {{fn: Function}} A holder of the raw import.
 */
export function leak() {
	return { fn: useSecret };
}

/**
 * Call a method a raw-imported class instance inherits.
 * @returns {Promise<string>} The result.
 */
export async function classMethod() {
	return await client.query();
}

/**
 * Call a function held in a raw-imported array.
 * @returns {Promise<string>} The result.
 */
export async function arrayFunction() {
	return await steps[0]();
}

/**
 * Call a function held in a raw-imported `let`.
 * @returns {Promise<string>} The result.
 */
export async function letFunction() {
	return await handler();
}
