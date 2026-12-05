/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_data_view_function_keys/owner/owner.mjs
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
 * @fileoverview The owner: holds the keyed collections, made by the fixture's plain table.
 * @module api_test_data_view_function_keys.owner
 */
import { makeValues } from "../lib/probes.mjs";

const values = makeValues();

export const map = values.map;
export const set = values.set;
export const weakMap = values.weakMap;
export const weakSet = values.weakSet;
