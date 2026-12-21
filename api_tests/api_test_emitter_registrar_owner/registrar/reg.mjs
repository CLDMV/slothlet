/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_registrar_owner/registrar/reg.mjs
 *	@Date: 2026-12-21T14:13:08-08:00 (1797891188)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T14:42:43-08:00 (1797892963)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 — the module that registers a listener on another module's emitter through the emitter node
 * itself (`self.bus.plain.on(...)`, `self.bus.lay.on(...)`): the listener is this module's code, and what it runs for
 * is whoever the registration records.
 *
 * @module api_tests/api_test_emitter_registrar_owner/registrar/reg
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The emitter nodes the registrar registers on, reached through the node and never the raw emitter.
 * @type {Record<string, function(): *>}
 */
const NODES = {
	plain: () => self.bus.plain,
	lay: () => self.bus.lay
};

/**
 * Register one listener of this module's own on an emitter node: the listener's body reads another module, so what
 * the listener runs for is told by what the body's read answers, and every run is marked on `globalThis`.
 * @param {string} shape - The emitter node to register on, `"plain"` or `"lay"`.
 * @returns {string} What was registered.
 * @public
 * @example
 * register("plain"); // "registered"
 */
export function register(shape) {
	const listener = async function registeredListener() {
		globalThis.__registrarOwnerRuns = (globalThis.__registrarOwnerRuns ?? 0) + 1;
		globalThis.__registrarOwnerPending = (globalThis.__registrarOwnerPending ?? 0) + 1;
		const results = (globalThis.__registrarOwnerResults ??= []);
		try {
			// Awaited so a lazy resolver's deferred read settles inside the listener's own run, never outside it, and
			// returned so what a table reader's entry answered is what the body's read answered.
			const value = await self.vault.box.get();
			results.push(value);
			return value;
		} catch (error) {
			const code = error?.code ?? error?.message;
			results.push(code);
			return code;
		} finally {
			globalThis.__registrarOwnerPending -= 1;
		}
	};
	globalThis.__registrarOwnerListener = listener;
	NODES[shape]().on("evt", listener);
	return "registered";
}

/**
 * A marker the module holds beside its registration.
 * @returns {string} A marker.
 * @public
 * @example
 * kind(); // "registrar"
 */
export function kind() {
	return "registrar";
}
