/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-mapping-throw.test.vitest.mjs
 *	@Date: 2026-12-11T00:00:00-08:00 (1796976000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T02:35:14-08:00 (1796985314)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A mapping (`mapReason`, the view's crossing the queued promise's rejection rides) that throws must
 * not hang the call nor skip the shutdown's remaining waiters (#1254, review S1). The rows are `todo` because the
 * throw cannot be driven: `crossTo` is module-internal to the membrane (not an export), the views layer re-fetches
 * it from the per-instance methods table, and `crossTo`'s own guard views any value that refuses to be described
 * rather than propagating a throw — so neither a module mock nor a hostile reason value can make the mapping throw,
 * and the guarantee's forwarder is unreachable from a test without a production seam, which is a maintainer call.
 * @module tests/vitests/suites/lazy/lazy-mapping-throw
 */

import { describe, it } from "vitest";

describe("a mapping that throws cannot hang a call nor stop the shutdown (#1254)", () => {
	it.todo("R2-3 forwarding: a throwing mapping rejects the call instead of hanging it");

	it.todo("R2-3 ended waiter: a throwing mapping settles its own waiter and the shutdown goes on to the next");
});
