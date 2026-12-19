/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1646_nested_handed_caller/x/x.mjs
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

/** Fixture for #1646: hands the runner a callback that calls y, which hands its own callback to the runner inside the run. */
export const nest = (place = "run") =>
	self.r.argSlow(async () => {
		await null;
		self.g.open();
		return self.y.hand(place);
	}, place);
/** The same, the runner re-exported from a file outside the api tree. */
export const nestE = (place = "run") =>
	self.e.argSlow(async () => {
		await null;
		self.g.open();
		return self.y.handE(place);
	}, place);
/** The same, the runner the module's default export. */
export const nestD = (place = "run") =>
	self.d.argSlow(async () => {
		await null;
		self.g.open();
		return self.y.handD(place);
	}, place);
