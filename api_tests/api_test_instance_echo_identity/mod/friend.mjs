/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_echo_identity/mod/friend.mjs
 *	@Date: 2026-12-14T02:48:53-08:00 (1797245333)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T23:43:37-08:00 (1797666217)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** A module no rule refuses anything: its node handed to a method of the instance reaches the private field. */
export function peek() {
	const box = self.box;
	return box.peek(box.me);
}

/** A module no rule refuses anything hands the instance's node, through a method of the instance, to the guest's leaf. */
export function forward() {
	const box = self.box;
	return box.forward(self.guest.take, box);
}
