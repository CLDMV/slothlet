/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1951_self_reference_deny/mods/held-inst/syn.mjs
 *	@Date: 2026-12-22T06:43:07-08:00 (1797950587)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T06:48:26-08:00 (1797950906)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

class C {
	constructor() {
		this.k = 1;
		this.n = 2;
		this.inner = { v: 1 };
	}
}
export const x = new C();
