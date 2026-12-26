/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1639_helper_run_callback/api/r/r.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:00:00-08:00 (1797667200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
import { openRun as helperOpenRun } from "../../lib/helper.mjs";

/** Fixture for #1639: a run a helper file opens for a leaf of this file, beside a pending leaf. */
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

/** A second leaf of the same file: after its own `await`, a helper opens the run for it. */
export const viaHelper = (place = "partial") =>
	(async () => {
		await null;
		const fn = () => Promise.all([code(() => self.a.l5()), code(() => self.b.other())]);
		return helperOpenRun(place, fn);
	})();
