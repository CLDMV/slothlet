/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_modes_processor_direct/api/case3obj/case3obj.mjs
 *	@Date: 2026-11-28T00:00:00-08:00 (1795852800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T00:00:00-08:00 (1795852800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A folder's self-named file with an object named after the folder and another named export.
 * @module api_test_modes_processor_direct/case3obj/case3obj.mjs
 */

export const case3obj = {
	alpha() {
		return "alpha";
	},
	beta: 2
};

export function other() {
	return "other";
}
