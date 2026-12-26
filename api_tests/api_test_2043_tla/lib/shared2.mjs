/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/lib/shared2.mjs
 *	@Date: 2026-12-22T08:18:14-08:00 (1797956294)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:20:53-08:00 (1797956453)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The second module with a top-level `await`: `beta.mjs` starts loading it with a dynamic `import()`
 * while its own load is still going, `gamma.mjs` imports it and waits, so its top level runs in `beta.mjs`'s flow. It
 * waits until `gamma.mjs` is being evaluated (see `gate2.mjs`), so that is the order on any machine.
 * @module api_test_2043_tla.lib.shared2
 */
import { gate2 } from "./gate2.mjs";

await gate2;

export const ready2 = true;
