/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_pin_host_only/api/other/run.mjs
 *	@Date: 2026-11-28T21:58:17-08:00 (1795931897)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T22:42:51-08:00 (1795934571)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that is handed a host-made pinner, or a host function that uses one, while its own leaf runs.
 * @module api_test_pin_host_only/other/run
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Call a host function that pins a callback this leaf wrote, as `ctx.commands.register` would.
 * @param {{ register: (fn: Function) => Function }} ctx - What the host hands in.
 * @returns {Promise<string|null>} Who the target saw as its caller inside the pinned callback.
 */
export async function activate(ctx) {
	const pinned = ctx.register(() => self.target.who.me());
	return pinned();
}

/**
 * Call a host function while this leaf runs, as an extension calling `ctx.commands.register` does.
 * @param {() => *} hostFn - A host function.
 * @returns {Promise<*>} What it returns.
 */
export async function callHost(hostFn) {
	return hostFn();
}

/**
 * Use a pinner the host leaked to this module.
 * @param {(fn: Function) => Function} pinner - A pinner made for another node.
 * @returns {Promise<string|null>} Who the target saw as its caller inside the pinned callback.
 */
export async function useLeaked(pinner) {
	return pinner(() => self.target.who.me())();
}

/**
 * Who the target sees when this module calls it directly.
 * @returns {Promise<string|null>} The caller path.
 */
export async function direct() {
	return self.target.who.me();
}

/**
 * Try to make a pinner from module code.
 * @param {string} path - The node to pin as.
 * @returns {Promise<*>} `"made"`, or `{ code }`.
 */
export async function makePinner(path) {
	try {
		self.slothlet.pin.as(path);
		return "made";
	} catch (error) {
		return { code: error?.code ?? String(error) };
	}
}
