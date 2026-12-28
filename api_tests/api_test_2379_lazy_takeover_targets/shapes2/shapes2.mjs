/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2379_lazy_takeover_targets/shapes2/shapes2.mjs
 *	@Date: 2026-12-27T16:59:32-08:00 (1798419572)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:18:23-08:00 (1798431503)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export class Foo {
	hiSecret() {
		return "clean";
	}
	static hiStatic = "S";
}

export const give = () => self.shapes2.Foo.prototype;
