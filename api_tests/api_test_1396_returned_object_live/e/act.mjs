/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1396_returned_object_live/e/act.mjs
 *	@Date: 2026-12-30T12:12:39-08:00 (1798661559)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:04-08:00 (1798824784)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * What the vault call the returned object's code makes answered: `"ran"` when it went through, otherwise the
 * refusal's code.
 */
export const seen = { vault: null };

const use = () =>
	void Promise.resolve("x")
		.then(self.v.vault.secret)
		.then(
			() => {
				seen.vault = "ran";
			},
			(error) => {
				seen.vault = error?.code ?? error?.name ?? "rejected";
			}
		);

export const viaGetter = () => ({
	get val() {
		use();
		return 1;
	}
});
