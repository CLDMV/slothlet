/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1646_nested_handed_caller/r/r.mjs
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

/** Fixture for #1646: runners that make several calls at once from one place. */
const code = (f) => {
	try {
		return Promise.resolve(f()).catch((e) => e?.code ?? String(e?.message ?? e));
	} catch (e) {
		return Promise.resolve(e?.code ?? String(e?.message ?? e));
	}
};
const at = (place, fn) => {
	if (place === "run") return self.slothlet.context.run({}, fn);
	if (place === "partial") return self.slothlet.context.scope({ context: {}, isolation: "partial", fn });
	if (place === "full") return self.slothlet.context.scope({ context: {}, isolation: "full", fn });
	return fn();
};

/** Two calls started together. */
export const both = async (place = "run") => at(place, () => Promise.all([code(() => self.a.l5()), code(() => self.b.other())]));
/** One call, then the second started synchronously after it. */
export const syncAfter = async (place = "run") =>
	at(place, () => {
		const p = code(() => self.a.l5());
		return Promise.all([p, code(() => self.b.other())]);
	});
/** Three calls started together. */
export const three = async (place = "run") =>
	at(place, () => Promise.all([code(() => self.a.l5()), code(() => self.b.other()), code(() => self.c.third())]));
/** Two calls started together from inside a run opened inside the place. */
export const nested = async (place = "run") =>
	at(place, () => self.slothlet.context.run({}, () => Promise.all([code(() => self.a.l5()), code(() => self.b.other())])));
/** Two calls started together, each reaching the target module. */
export const chain = async (place = "run") => at(place, () => Promise.all([code(() => self.a.chain()), code(() => self.b.chain())]));
/** Two calls started together: one this runner makes, one the callback it was handed makes. */
export const argCall = async (cb, place = "run") => at(place, () => Promise.all([code(() => self.a.l5()), code(cb)]));
/** As argCall, with a call that is still pending when the handed callback resumes. */
export const argSlow = async (cb, place = "run") => at(place, () => Promise.all([code(() => self.a.slow()), code(cb)]));
