/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/api/alpha.mjs
 *	@Date: 2026-12-22T08:17:18-08:00 (1797956238)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:58-08:00 (1798824838)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The api file that starts loading `lib/shared.mjs` first. The `import()` is not awaited, so this file's
 * load completes while the shared module is still evaluating, and the next file's load waits on it. Its top level also
 * registers a listener on the bus, which a later job of another file's fires.
 * @module api_test_2043_tla.api.alpha
 */
import { bus } from "../lib/bus.mjs";
import { self } from "@cldmv/slothlet/runtime";

import("../lib/shared.mjs");

bus.on("ping", () => {
	try {
		globalThis.__tlaHeard.alpha = self.vault.get();
	} catch (error) {
		globalThis.__tlaHeard.alpha = error?.code ?? String(error?.message ?? error);
	}
});

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
