/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1639_resumed_call_run_callback/q/q.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T14:10:45-08:00 (1797804645)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** Fixture for #1639: a leaf that runs the function it is handed, as its own call. */
export const hand = (fn) => fn();

/** A leaf that hands a function of its own out through `globalThis` and its return: the code whose definer the run has to still name. */
export const make = () => {
	const makeOther = () => self.b.other();
	globalThis.__slothlet1639make = makeOther;
	return makeOther;
};

/** A leaf that hands a function which opens the run out through `globalThis` and its return. */
export const opener = (place = "partial") => {
	const open = () => {
		const guard = (f) => {
			try {
				return Promise.resolve(f()).catch((e) => e?.code ?? String(e?.message ?? e));
			} catch (e) {
				return Promise.resolve(e?.code ?? String(e?.message ?? e));
			}
		};
		return self.slothlet.context.scope({
			context: {},
			fn: () => Promise.all([guard(() => self.a.l5()), guard(() => self.b.other())]),
			isolation: place
		});
	};
	globalThis.__slothlet1639opener = open;
	return open;
};
