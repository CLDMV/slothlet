/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unread_getter/ns/ns.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:57:42-08:00 (1797814662)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module whose getters answer the holder's functions, beside the hands.
 * @module api_tests/api_test_unread_getter/ns/ns
 */

import { held } from "../lib/held.mjs";
import { state } from "../lib/state.mjs";

/** The count a getter adds to its own runs. */
const ran = (key) => {
	state.runs[key] = (state.runs[key] ?? 0) + 1;
};

/** The object the `outer` getter answers, whose `inner` getter answers the holder's function. */
const outer = {
	get inner() {
		ran("inner");
		if (state.throwing.inner) throw state.failure ?? new RangeError("the inner getter failed");
		return held.fn;
	}
};

/** The class whose instances' `code` accessor answers the holder's function. */
class Keeper {
	get code() {
		ran("code");
		if (state.throwing.code) throw state.failure ?? new RangeError("the accessor failed");
		return held.fn;
	}
}

const keeper = new Keeper();

/** The members: the hands first, then the getters. */
const members = {
	hand() {
		ran("hand");
		return held.fn;
	},
	hand2() {
		ran("hand2");
		return held.fn2;
	},
	bound() {
		return held.fn.bind(null);
	}
};

Object.defineProperty(members, "go", {
	enumerable: true,
	configurable: true,
	get() {
		ran("go");
		if (state.throwing.go) throw state.failure ?? new RangeError("the getter failed");
		return held.fn;
	}
});
Object.defineProperty(members, "selfCall", {
	enumerable: true,
	configurable: true,
	get() {
		ran("selfCall");
		return members.hand();
	}
});
Object.defineProperty(members, "pgo", {
	enumerable: true,
	configurable: true,
	get() {
		ran("pgo");
		return held.make();
	}
});
Object.defineProperty(members, "outer", {
	enumerable: true,
	configurable: true,
	get() {
		ran("outer");
		return outer;
	}
});
Object.defineProperty(members, "inst", {
	enumerable: true,
	configurable: true,
	get() {
		ran("inst");
		return keeper;
	}
});
Object.defineProperty(members, "flicker", {
	enumerable: true,
	configurable: true,
	get() {
		ran("flicker");
		return state.flip ? held.fn : held.fn2;
	}
});

export default members;
