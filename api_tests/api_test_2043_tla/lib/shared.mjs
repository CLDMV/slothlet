/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/lib/shared.mjs
 *	@Date: 2026-12-21T22:24:17-08:00 (1797920657)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T22:24:17-08:00 (1797920657)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module with a top-level `await` two api files import: `alpha.mjs` starts loading it and does not
 * wait for it, `beta.mjs` imports it and waits. Under Node's own loader the file waiting on it is evaluated in the flow
 * that started the awaited module, so its top level runs in that file's load. It waits until `beta.mjs` is being
 * evaluated (see `gate.mjs`), so that is the order on any machine.
 * @module api_test_2043_tla.lib.shared
 */
import { gate } from "./gate.mjs";

await gate;

/**
 * Whether the module finished evaluating.
 * @returns {boolean} True.
 */
export const ready = () => true;
