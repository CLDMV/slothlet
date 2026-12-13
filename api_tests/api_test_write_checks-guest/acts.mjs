/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_checks-guest/acts.mjs
 *	@Date: 2026-12-13T01:42:59-08:00 (1797154979)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T01:51:12-08:00 (1797155472)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const attempt = (action) => {
	try {
		action();
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
};

/** Takes `sx`'s set half from `data.obj`'s description, to hand on. */
export const setHalf = () => {
	const descriptor = Object.getOwnPropertyDescriptor(self.data.obj, "sx");
	if (!descriptor || typeof descriptor.set !== "function") throw new Error("no set half");
	return descriptor.set;
};

/** Runs the set half the description of `data.obj.sx` held, on the node. */
export const takeSet = () => attempt(() => setHalf().call(self.data.obj, 5));

/** Writes the holder directly, to compare the taken half against the assignment it must answer as. */
export const direct = () => attempt(() => (self.data.obj.store = 7));
