/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api/tools.mjs
 *	@Date: 2026-11-28T21:47:46-08:00 (1795931266)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T21:50:38-08:00 (1795931438)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A mounted module that tries to pin a callback to itself.
 * @module api_test_pin_host_only/modules/tools
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Pin a callback to this module and run it.
 * @returns {Promise<*>} `"pinned"`, or `{ code }`.
 */
export async function pinSelf() {
	try {
		return self.slothlet.pin(() => "pinned")();
	} catch (error) {
		return { code: error?.code ?? String(error) };
	}
}
