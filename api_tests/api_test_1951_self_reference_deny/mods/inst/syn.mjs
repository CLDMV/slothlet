/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1951_self_reference_deny/mods/inst/syn.mjs
 *	@Date: 2026-12-21T18:52:31-08:00 (1797907951)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T18:53:12-08:00 (1797907992)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A class instance that holds itself: the member must answer as the node, never as a raw object (#1951, #1375).
 */
class C {
	constructor() {
		this.me = this;
	}
}
const x = { secret: "s", inst: new C() };
export { x };
