/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_result_rules/base/store.mjs
 *	@Date: 2026-12-12T00:00:00-08:00 (1797062400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:00:00-08:00 (1797062400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The base module's store: getters whose results cover the kinds a rule on a getter has to protect, and
 * counters that show whether a getter ran at all.
 */
import { self } from "@cldmv/slothlet/runtime";

/** One object two getters hand back, so identity through them can be checked. */
const shared = {
	s: "value",
	fn() {
		return "called";
	}
};

/** A class whose instances a getter hands back. */
class Box {
	constructor() {
		this.mark = "boxed";
	}
}

/** A function a getter hands back. */
function given() {
	return "given";
}

export default {
	runs: { obj: 0, again: 0, plain: 0, nested: 0, list: 0, instance: 0, fn: 0, promised: 0, node: 0, data: 0, writable: 0 },
	get obj() {
		this.runs.obj += 1;
		return shared;
	},
	get again() {
		this.runs.again += 1;
		return shared;
	},
	get plain() {
		this.runs.plain += 1;
		return shared;
	},
	get nested() {
		this.runs.nested += 1;
		return {
			inner: {
				deep: "deep",
				open: "open",
				fn() {
					return "called";
				}
			}
		};
	},
	get list() {
		this.runs.list += 1;
		return [1, 2, 3];
	},
	get instance() {
		this.runs.instance += 1;
		return new Box();
	},
	get fn() {
		this.runs.fn += 1;
		return given;
	},
	get promised() {
		this.runs.promised += 1;
		return Promise.resolve({ s: "promised" });
	},
	get node() {
		this.runs.node += 1;
		return self.cache;
	},
	get data() {
		this.runs.data += 1;
		return 7;
	},
	/** The data twin of `nested`: a plain member holding the same shape, which becomes a node of its own. */
	direct: {
		inner: {
			deep: "deep",
			open: "open",
			fn() {
				return "called";
			}
		}
	},
	/** A fresh object every read, so write rows never see what an earlier one wrote. */
	get writable() {
		this.runs.writable += 1;
		return {
			s: "start",
			fn() {
				return "called";
			}
		};
	}
};
