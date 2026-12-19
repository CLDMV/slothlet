/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1646_nested_handed_caller/y/y.mjs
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

/** Fixture for #1646: hands its own callback to the runner, from code the runner was itself handed. */
export const hand = (place = "run") =>
	self.r.argCall(async () => {
		await null;
		return self.b.other();
	}, place);
/** The same, the runner re-exported from a file outside the api tree. */
export const handE = (place = "run") =>
	self.e.argCall(async () => {
		await null;
		return self.b.other();
	}, place);
/** The same, the runner the module's default export. */
export const handD = (place = "run") =>
	self.d(async () => {
		await null;
		return self.b.other();
	}, place);
