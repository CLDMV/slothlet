/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_json_cycle/lib/classes.mjs
 *	@Date: 2026-12-27T19:19:29-08:00 (1798427969)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T19:30:00-08:00 (1798428600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Classes whose instances answer from a private field, so a copy of an instance throws where the
 * instance answers. Imported by the fixture's exports and by the caller whose replacer reads them.
 * @module api_test_2050_json_cycle.lib.classes
 */
export class Money {
	#cents;
	constructor(cents) {
		this.#cents = cents;
		this.cur = "USD";
	}
	format() {
		return `$${this.#cents}`;
	}
}

export class Loop {
	#value = "kept";
	constructor() {
		this.self = this;
	}
	read() {
		return this.#value;
	}
}
