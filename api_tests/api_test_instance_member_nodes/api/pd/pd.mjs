/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/pd/pd.mjs
 *	@Date: 2026-12-14T12:48:12-08:00 (1797281292)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T18:36:35-08:00 (1797302195)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A plain object export that holds a module's own Proxy over a target the module changes through a control member.
 * @module api_test_instance_member_nodes.api.pd.pd
 */
const target = { a: 1, o: { k: 1 } };

export default {
	deep: { l2: new Proxy(target, {}) },
	ctl: {
		/**
		 * Remove a member from the Proxy's target.
		 * @param {string} key - The member's name.
		 * @returns {void}
		 */
		drop(key) {
			delete target[key];
		}
	}
};
