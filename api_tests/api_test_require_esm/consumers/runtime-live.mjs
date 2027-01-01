/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_require_esm/consumers/runtime-live.mjs
 *	@Date: 2026-11-27T21:56:34-08:00 (1795845394)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:16-08:00 (1798825156)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A package's ESM entry that imports `@cldmv/slothlet/runtime/live` statically, which Node's `require(esm)` has to load (#1034).
 * @module api_test_require_esm.consumers.runtime-live
 */
import * as entry from "@cldmv/slothlet/runtime/live";

/** The names `@cldmv/slothlet/runtime/live` exports. */
export const names = Object.keys(entry);
