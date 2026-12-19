/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1646_nested_handed_caller/d/d.mjs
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

/** Fixture for #1646: a runner that is the module's default export, beside a named one. */
export default async function (cb, place = "run") {
	return at(place, () => Promise.all([code(() => self.a.l5()), code(cb)]));
}
export const argSlow = async (cb, place = "run") => at(place, () => Promise.all([code(() => self.a.slow()), code(cb)]));
