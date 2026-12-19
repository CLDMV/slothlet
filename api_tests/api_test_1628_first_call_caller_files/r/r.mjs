/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1628_first_call_caller_files/r/r.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:00:00-08:00 (1797580800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** Fixture for #1628: runners that make the call to `a.l5` from inside a run or scope of their own. */
const code = (p) => p.catch((e) => e?.code ?? String(e?.message ?? e));

/** The run is closed before the call goes through. */
export const lateRunL5 = async () => {
	const h = {};
	self.slothlet.context.run({}, () => {
		h.p = self.a.l5();
		h.p.catch(() => {});
	});
	return h.p;
};
/** A run inside a run. */
export const nested = async () => self.slothlet.context.run({}, () => self.slothlet.context.run({}, () => self.a.l5()));
/** A run that hands the chain on. */
export const chainRun = async () => self.slothlet.context.run({}, () => self.a.l5());
/** A partial scope. */
export const partial = async () => self.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => self.a.l5() });
/** A full scope. */
export const full = async () => self.slothlet.context.scope({ context: {}, isolation: "full", fn: () => self.a.l5() });
/** The call is made from a timer inside the run. */
export const timer = async () =>
	self.slothlet.context.run(
		{},
		() =>
			new Promise((resolve, reject) => {
				setTimeout(() => self.a.l5().then(resolve, reject), 0);
			})
	);
/** Two calls started in one run. */
export const both = async () => self.slothlet.context.run({}, () => Promise.all([code(self.a.l5()), code(self.b.other())]));
