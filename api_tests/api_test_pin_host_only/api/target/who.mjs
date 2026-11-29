/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_pin_host_only/api/target/who.mjs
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
 * @fileoverview Reports the caller it is called with.
 * @module api_test_pin_host_only/target/who
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The api path of the leaf calling this one.
 * @returns {string|null} The caller's path.
 */
export function me() {
	const caller = self.slothlet.metadata.caller();
	return caller?.apiPath ?? caller?.path ?? null;
}
