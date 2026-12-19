/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1633_concurrent_run_calls/x/x.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:00:00-08:00 (1797580800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** Fixture for #1633: a module that hands a callback, which awaits first, to the runner. */
export const passAsync = (place = "run") =>
	self.r.argCall(async () => {
		await null;
		return self.b.other();
	}, place);
/** The same, handing a callback that does not await first. */
export const passSync = (place = "run") => self.r.argCall(() => self.b.other(), place);
/** A callback that awaits first, handed to a runner whose own call is still pending. */
export const slowAsync = (place = "run") =>
	self.r.argSlow(async () => {
		await null;
		return self.b.other();
	}, place);
/** A callback that does not await first, handed to a runner whose own call is still pending. */
export const slowSync = (place = "run") => self.r.argSlow(() => self.b.other(), place);
