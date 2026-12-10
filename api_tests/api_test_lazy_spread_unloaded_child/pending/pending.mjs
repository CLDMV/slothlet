/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lazy_spread_unloaded_child/pending/pending.mjs
 *	@Date: 2026-12-09T03:04:01-08:00 (1796814241)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T13:47:35-08:00 (1796852855)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

// The closure is stored at the file's top level, so it is on a global as soon as the module has
// loaded; the `await` below is inside the exported function, so what stays pending is a call of it.
// The call marks itself started as its first statement and holds until the host releases it, so the
// row that calls the closure mid-call waits for both and has no timing to race (#1267).
globalThis.pendingSpread = () => ({ ...self.ns });
globalThis.releasePendingCall = () => release?.();

let release;
export default async function pending() {
	globalThis.pendingCallStarted = true;
	await new Promise((resolve) => {
		release = resolve;
	});
	return "kept";
}
