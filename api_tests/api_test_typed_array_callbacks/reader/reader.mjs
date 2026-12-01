/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_typed_array_callbacks/reader/reader.mjs
 *	@Date: 2026-12-01T10:40:02-08:00 (1796150402)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T11:09:43-08:00 (1796152183)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reader: runs the probes on the owner's typed arrays read through `self`.
 * @module api_test_typed_array_callbacks.reader
 */
import { self } from "@cldmv/slothlet/runtime";
import { probe } from "../lib/probes.mjs";

/**
 * Run every probe on the owner's typed arrays.
 * @returns {Record<string, object>} Each probe's outcome.
 */
export function viaSelf() {
	return probe({ u8: self.owner.u8, f32: self.owner.f32 });
}
