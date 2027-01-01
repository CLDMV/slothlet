/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1647_subfolder_module_await/api/user.mjs
 *	@Date: 2026-12-18T18:45:45-08:00 (1797648345)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:33-08:00 (1798824813)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
export async function heir(key, value) {
	await self.o;
	await self.o[key];
	const h = Object.create(self.o);
	let out = "taken";
	try {
		h[key] = value;
	} catch (e) {
		out = e.code || e.constructor.name;
	}
	return [out, Object.hasOwn(h, key), Object.getOwnPropertyDescriptor(h, key)?.value, self.o[key]];
}
