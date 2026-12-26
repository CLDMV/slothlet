/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1639_pending_leaf_run_callback/r/r.mjs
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

/** Fixture for #1639: one leaf still pending while another leaf of the same file opens a run. */
const code = (f) => {
	try {
		return Promise.resolve(f()).catch((e) => e?.code ?? String(e?.message ?? e));
	} catch (e) {
		return Promise.resolve(e?.code ?? String(e?.message ?? e));
	}
};

/** A leaf that is still pending while the run's callback makes its calls. */
export const slow = async () => {
	for (let i = 0; i < 8; i++) await null;
	return 1;
};

/** A second leaf of the same file: it opens the run whose callback makes the calls. */
export const sameFile = (place = "partial") =>
	(async () => {
		await null;
		const fn = () => Promise.all([code(() => self.a.l5()), code(() => self.b.other())]);
		if (place === "run") return self.slothlet.context.run({}, fn);
		return self.slothlet.context.scope({ context: {}, fn, isolation: place });
	})();
