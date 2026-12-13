/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/perms/box/perm.mjs
 *	@Date: 2026-12-12T15:58:03-08:00 (1797119883)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:02:33-08:00 (1797127353)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** The permission fixture: the getters call the module's own helper and another module's function (#1377). */
import { self } from "@cldmv/slothlet/runtime";

export const SIZE = Symbol("size");

class Holder {
	get size() {
		return `${this.own()}|${self.other.helper()}`;
	}
	get [SIZE]() {
		return `${this.own()}|${self.other.helper()}`;
	}
	own() {
		return "helped";
	}
}

export { Holder };
export default new Holder();
