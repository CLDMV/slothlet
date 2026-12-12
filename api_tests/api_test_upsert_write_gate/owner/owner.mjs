/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_upsert_write_gate/owner/owner.mjs
 *	@Date: 2026-12-01T09:08:11-08:00 (1796144891)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T09:13:07-08:00 (1796145187)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The owner: holds a `Map` and a `WeakMap`, made by the fixture's plain table, and makes them fresh again.
 * @module api_test_upsert_write_gate.owner
 */
import { makeValues } from "../lib/upserts.mjs";

const values = makeValues();

export const map = values.map;
export const weakMap = values.weakMap;

/** The object the weak map holds, kept under `"weakKey"` in the map. */
const present = values.map.get("weakKey");

/**
 * Put both values back to what they held when made. A key a step added to the weak map is never reached again: each
 * run of the steps uses keys of its own.
 * @returns {boolean} Done.
 */
export function reset() {
	map.clear();
	map.set("k", 1);
	map.set("weakKey", present);
	weakMap.set(present, 1);
	return true;
}
