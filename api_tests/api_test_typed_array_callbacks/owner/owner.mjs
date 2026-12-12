/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_typed_array_callbacks/owner/owner.mjs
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
 * @fileoverview The owner: holds the typed arrays, made by the fixture's plain table.
 * @module api_test_typed_array_callbacks.owner
 */
import { makeValues } from "../lib/probes.mjs";

const values = makeValues();

export const u8 = values.u8;
export const f32 = values.f32;
