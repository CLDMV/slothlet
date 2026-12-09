/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lazy_spread_unloaded_child/pending/pending.mjs
 *	@Date: 2026-12-09T03:28:21-08:00 (1796815701)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T03:32:08-08:00 (1796815928)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

// The closure is stored at the file's top level, before the `await` below: the module's load stays
// pending for as long as this promise does, and the closure is on a global the whole time.
globalThis.pendingSpread = () => ({ ...self.ns });

export default async function pending() {
	await new Promise((resolve) => setTimeout(resolve, 50));
	return "kept";
}
