/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2391_frozen/api/data/data.mjs
 *	@Date: 2026-12-30T16:11:53-08:00 (1798675913)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T16:19:10-08:00 (1798676350)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

class Svc {
	o = { b: 1 };
}
export const s = Object.freeze(new Svc());
export const writeB = () => {
	self.data.s.o.b = 5;
	return self.data.s.o.b;
};
