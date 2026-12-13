/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/hop/target.mjs
 *	@Date: 2026-12-12T22:35:16-08:00 (1797143716)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T22:35:16-08:00 (1797143716)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The leaf an instance member's `hop()` calls, so the leaf's `metadata.caller()` names the member's full path.
 * @returns {string} The caller's api path joined, or `none`.
 * @module api_test_instance_member_nodes.api.hop.target
 */
import { self } from "@cldmv/slothlet/runtime";

export async function target() {
	const caller = self.slothlet.metadata.caller();
	return Array.isArray(caller?.path) ? caller.path.join(".") : "none";
}
