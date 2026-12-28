/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2057_run_fixing/api/reader/read.mjs
 *	@Date: 2026-12-27T18:10:33-08:00 (1798423833)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T18:11:43-08:00 (1798423903)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const attempt = (read) => {
	try {
		return JSON.stringify(read()) ?? "undefined";
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
};

export const below = (place, key) => {
	const member = () => (place === "root" ? self[key] : self.data.obj[key]);
	return {
		value: attempt(() => member().hidden),
		json: attempt(() => member()),
		keys: attempt(() => Object.keys(member())),
		descriptor: attempt(() => Object.getOwnPropertyDescriptor(member(), "hidden"))
	};
};
