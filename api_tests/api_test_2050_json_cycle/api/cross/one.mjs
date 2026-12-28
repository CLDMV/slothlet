/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_json_cycle/api/cross/one.mjs
 *	@Date: 2026-12-22T04:35:00-08:00 (1797942900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T06:00:23-08:00 (1797948023)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview One half of a cycle that crosses two files: this file's export holds the other file's export,
 * which holds this one back (see lib/pair.mjs, where the pair is built, and two.mjs). Serializing `one` walks
 * into the other file's export and back.
 * @module api_test_2050_json_cycle.api.cross.one
 */
import { one as pairOne } from "../../lib/pair.mjs";

export const one = pairOne;
