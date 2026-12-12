/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shared_tla_ts/lib/shared.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T07:43:35-08:00 (1796571815)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module with a top-level `await` two api files import: `first.mjs` starts loading it and does not
 * wait for it, `second.mjs` imports it and waits. Under Node's own loader the file waiting on it is evaluated in the
 * flow that started the awaited module, so its top level can run in that file's load.
 * @module api_test_shared_tla_ts.lib.shared
 */
await new Promise((resolve) => setTimeout(resolve, 30));

/**
 * Whether the module finished evaluating.
 * @returns {boolean} True.
 */
export const ready = () => true;
