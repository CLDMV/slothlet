/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_accessor_at_start/api/box.mjs
 *	@Date: 2026-12-27T21:40:13-08:00 (1798436413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:45-08:00 (1798824825)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object that puts objects on its export after it is built, and holds a data member an accessor is put on.
 */
import { make, change, objects } from "../lib/make.mjs";

const lev = { z: 1 };
const obj = {
	lev,
	data: 7,
	ping: () => 1,
	grow() {
		lev.late = make("late");
		lev.nest = { me: 100, keep: () => 1 };
	},
	change: (name, kind, key) => change(name, kind, key)
};
objects.box = obj;

export default obj;
