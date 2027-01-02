/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_code_caller/api/fnn/fnn.mjs
 *	@Date: 2026-12-28T05:02:24-08:00 (1798462944)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T05:02:24-08:00 (1798462944)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A function with function members, beside a named export.
 * @module api_test_instance_member_code_caller.api.fnn.fnn
 */
import { self } from "@cldmv/slothlet/runtime";

export default function fnn() {
	return self.hop.who();
}
fnn.now = () => self.hop.who();
fnn.timer = () =>
	new Promise((resolve, reject) =>
		setTimeout(() => {
			try {
				resolve(self.hop.who());
			} catch (error) {
				reject(error);
			}
		}, 1)
	);

export const extra = 1;
