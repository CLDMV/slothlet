/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inherited_setter_run_reads/mod/priv.mjs
 *	@Date: 2026-12-14T04:15:50-08:00 (1797250550)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:30-08:00 (1798824990)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance whose accessors read and write a `#private` field.
 * @module api_tests/api_test_inherited_setter_run_reads/mod/priv
 */

class Priv {
	#x = 1;
	get g() {
		return this.#x;
	}
	set g(value) {
		this.#x = value;
	}
}

export default new Priv();
