/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2281_handed_plant_guest/api/x.mjs
 *	@Date: 2026-12-26T19:31:10-08:00 (1798342270)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T19:36:57-08:00 (1798342617)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** The write the module makes: into a value of `victim`, which this module does not own. */
const write = () => {
	self.victim.v.flag = "planted";
};

/** Stores the same function on the api root both ways: through the api the host passed, and through `self`. */
export function plant(api) {
	api.viaHanded = write;
	self.viaSelf = write;
}
