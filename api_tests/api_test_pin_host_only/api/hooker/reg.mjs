/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_pin_host_only/api/hooker/reg.mjs
 *	@Date: 2026-11-28T21:47:46-08:00 (1795931266)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T22:42:50-08:00 (1795934570)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that registers a hook and an event listener, which slothlet pins to it.
 * @module api_test_pin_host_only/hooker/reg
 */
import { self } from "@cldmv/slothlet/runtime";

/** What the hook and the listener saw as their own module, newest last. */
const seen = [];

/**
 * Register a before hook on `target.who.me` and a listener on `pin-host-only.ping`.
 * @returns {string} `"ok"`.
 */
export function register() {
	self.slothlet.hook.on("target.who.me:before", () => {
		seen.push(["hook", self.slothlet.metadata.self()?.path.join(".") ?? null]);
	});
	self.slothlet.event.on("pin-host-only.ping", () => {
		seen.push(["event", self.slothlet.metadata.self()?.path.join(".") ?? null]);
	});
	return "ok";
}

/**
 * What the hook and the listener saw, cleared as it is read.
 * @returns {Array<[string, string|null]>} The entries.
 */
export function taken() {
	return seen.splice(0);
}
