/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2343_instance_caller/nest/shelf.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:00:00-08:00 (1798012800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// An instance beside a named export, one folder down.
class Shelf {
	#kept = 42;
	itself() {
		return this;
	}
	kept() {
		return this.#kept;
	}
}

export default new Shelf();
export const size = 5;
