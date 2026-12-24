/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2343_detached_method/named.mjs
 *	@Date: 2026-12-23T12:00:00-08:00 (1798056000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:00:00-08:00 (1798056000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// An instance beside a named export (#2343).
class Counter {
	#step = 2;
	n = 1;
	name = "inst";
	arrow = () => 9;
	add() {
		return (this.n += this.#step);
	}
	one() {
		return 7;
	}
	tag() {
		const seen = this === undefined ? "none" : `${this.constructor.name}:${this.name}`;
		globalThis.__detached2343?.(seen);
		return seen;
	}
}

export default new Counter();

export const extra = 1;
