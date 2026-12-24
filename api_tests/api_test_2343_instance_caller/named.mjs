/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2343_instance_caller/named.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:00:00-08:00 (1798012800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// An instance whose methods call another module, beside a named export (#2343).
import { self } from "@cldmv/slothlet/runtime";

class C {
	constructor() {
		this.tools = { ask: () => self.hop.target() };
	}
	ask() {
		return self.hop.target();
	}
	async later() {
		await null;
		await new Promise((resolve) => setTimeout(resolve, 2));
		const first = self.hop.target();
		await null;
		return `${await first}|${await self.hop.target()}`;
	}
}

export default new C();

export const extra = 1;
