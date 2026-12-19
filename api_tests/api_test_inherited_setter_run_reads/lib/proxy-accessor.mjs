/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inherited_setter_run_reads/lib/proxy-accessor.mjs
 *	@Date: 2026-12-14T03:42:43-08:00 (1797248563)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T06:24:13-08:00 (1797258253)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The object a test puts under a trap-less Proxy and onto the prox instance as its prototype: its accessor answers the
 * instance as the receiver, as plain JavaScript forwards a Proxy write.
 * @module api_tests/api_test_inherited_setter_run_reads/lib/proxy-accessor
 */

export const accessor = {
	get px() {
		return this.pstore;
	},
	set px(value) {
		this.pstore = value;
	}
};
