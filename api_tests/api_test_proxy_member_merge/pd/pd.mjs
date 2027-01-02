/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_proxy_member_merge/pd/pd.mjs
 *	@Date: 2026-12-18T10:00:00-08:00 (1797616800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T10:00:00-08:00 (1797616800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A Proxy member whose target loses a member after it was read, and a control that drops it.
 * @module api_test_proxy_member_merge.pd.pd
 */

const target = { a: 1, o: { k: 1 } };

export default {
	deep: { l2: new Proxy(target, {}) },
	ctl: {
		drop(key) {
			delete target[key];
		}
	}
};
