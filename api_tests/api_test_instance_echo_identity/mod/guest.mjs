/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_echo_identity/mod/guest.mjs
 *	@Date: 2026-12-14T02:48:53-08:00 (1797245333)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T23:19:19-08:00 (1797664759)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** What reading a member answers, or the error code reading it threw. */
const attempt = (fn) => {
	try {
		return fn();
	} catch (error) {
		return error.code ?? error.message;
	}
};

export function probe() {
	const box = self.box;
	return {
		me: box.me === box,
		who: box.who() === box,
		store: attempt(() => box.store),
		throughThis: attempt(() => box.me.store)
	};
}

/** Reads `store` off what it is given, as this module. */
export function take(node) {
	return attempt(() => node.store);
}

/** Hands its own node to a method of the instance that passes it on to this module's own leaf. */
export function forwardLeaf() {
	const box = self.box;
	return box.forward(self.guest.take, box);
}

/** Hands its own node to a method of the instance that passes it on to a callback this module wrote. */
export function forwardCallback() {
	const box = self.box;
	return box.forward((node) => attempt(() => node.store), box);
}
