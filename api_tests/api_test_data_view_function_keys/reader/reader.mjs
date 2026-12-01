/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_data_view_function_keys/reader/reader.mjs
 *	@Date: 2026-12-01T09:07:17-08:00 (1796144837)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T09:10:33-08:00 (1796145033)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reader: runs the probes on the owner's collections read through `self`.
 * @module api_test_data_view_function_keys.reader
 */
import { self } from "@cldmv/slothlet/runtime";
import { probe } from "../lib/probes.mjs";

/**
 * Run every probe on the owner's collections.
 * @returns {Record<string, object>} Each probe's outcome.
 */
export function viaSelf() {
	return probe(() => ({ map: self.owner.map, set: self.owner.set, weakMap: self.owner.weakMap, weakSet: self.owner.weakSet }));
}
