/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_method_swap/lib/thing.mjs
 *	@Date: 2026-12-08T02:45:54-08:00 (1796726754)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T02:49:22-08:00 (1796726962)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

export class Thing {
	v() {
		return "old";
	}
}
export const original = Thing.prototype.v;
