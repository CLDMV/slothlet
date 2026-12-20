/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1646_nested_handed_caller/g/g.mjs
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

/** Fixture for #1646: a gate the test controls. A call waits on it until code opens it, which arms the next one. */
let release = null;
let gate = null;
const arm = () => {
	gate = new Promise((resolve) => {
		release = resolve;
	});
};
arm();
export const wait = () => gate;
export const open = () => {
	release();
	arm();
};
