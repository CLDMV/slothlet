/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2541_handed_instance_guest/api/x.mjs
 *	@Date: 2026-12-31T23:33:32-08:00 (1798788812)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T23:35:43-08:00 (1798788943)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** The write the module makes: into a value of `victim`, which this module does not own. */
class Job {
	hit() {
		self.victim.v.flag = "guest";
		return "WROTE";
	}
}

/** Places an instance of its own on the api root through `self`. */
export const viaSelf = () => {
	self.one = new Job();
};

/** Places an instance of its own on the api root through the api the host passed. */
export const viaApi = (api) => {
	api.two = new Job();
};

/** Places an instance of its own on the api root by a definition through the api the host passed. */
export const viaDefine = (api) => {
	Object.defineProperty(api, "three", { value: new Job(), writable: true, enumerable: true, configurable: true });
};
