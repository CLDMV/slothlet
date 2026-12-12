/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_other_instance_import/second/lib/store.mjs
 *	@Date: 2026-12-07T04:48:21-08:00 (1796647701)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-07T05:00:16-08:00 (1796648416)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A lib file holding module state: one copy per instance.
 * @module api_tests/api_test_other_instance_import/store
 */

/** The state. */
export const state = { value: "initial", counter: 0 };

/**
 * Count one write.
 * @returns {number} The count.
 */
export function bump() {
	return ++state.counter;
}
