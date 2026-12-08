/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_ambiguous/api/b.mjs
 *	@Date: 2026-12-06T17:08:01-08:00 (1796605681)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *		@Last modified time: 2026-12-06T22:08:22-08:00 (1796623702)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// The helper is shared: b.mjs imports the same lib/shared.mjs a.mjs does, so two loads of the instance are pending
// while the helper's top level registers (#1175). a.mjs's load starts first and reaches the helper first.
import { self } from "@cldmv/slothlet/runtime";
import "../lib/shared.mjs";

export const ping = () => "pong";
// b's leaf calls a's leaf, which fires the helper's bus: the listener's access runs with b's code further out on
// the stack, and b's rules hold the read as much as a's do.
export const fireThroughA = async () => {
	await self.a.fire();
	return self.a.lastRead();
};
