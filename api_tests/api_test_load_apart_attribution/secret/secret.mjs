/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_load_apart_attribution/secret/secret.mjs
 *	@Date: 2026-12-08T06:18:12-08:00 (1796739492)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T07:38:30-08:00 (1796744310)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The identity the context manager returns inside this leaf, as the leaf running: its module and path, or the refusal
 * the identity read gave when the walk resolved the running code to no one's.
 * @returns {string} The identity.
 */
export function who() {
	try {
		const me = self.slothlet.metadata.self();
		return `${me.module}:${me.path.join(".")}`;
	} catch (error) {
		return `${error?.code ?? "threw"}`;
	}
}
