/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lazy_spread_unloaded_child/pending/pending.mjs
 *	@Date: 2026-12-09T03:04:01-08:00 (1796814241)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T06:13:46-08:00 (1796825626)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

// The closure is stored at the file's top level, so it is on a global as soon as the module has
// loaded; the `await` below is inside the exported function, so what stays pending is a call of it.
globalThis.pendingSpread = () => ({ ...self.ns });

export default async function pending() {
	await new Promise((resolve) => setTimeout(resolve, 50));
	return "kept";
}
