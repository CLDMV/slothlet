/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2300_host_proxy/api/store.mjs
 *	@Date: 2026-12-27T05:40:46+00:00 (1798350046)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T22:20:14-08:00 (1798352414)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module whose data the host assigns into after load: `late` carries the Proxy the host puts there, and `x1`
 * is the Proxy the module exports itself (the control that already refuses).
 * @module api_test_2300_host_proxy.api.store
 */
import { self } from "@cldmv/slothlet/runtime";

export const late = { note: 1 };

/** Put the framework's namespace, as this module reads it, on this module's own node. */
export function keepNamespace() {
	self.store.late.ns = self.slothlet;
}

/** Put a Proxy of this module's own on this module's own node. */
export function assignProxy() {
	self.store.late.x = new Proxy({ s: "v" }, {});
}

/** What this module reads through the Proxy it assigned. */
export function readAssigned() {
	return self.store.late.x.s;
}

export const x1 = new Proxy({ obj: { k: 1 }, fn: () => 1 }, {});
