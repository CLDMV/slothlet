/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/lib/instance.mjs
 *	@Date: 2026-12-12T22:35:16-08:00 (1797143716)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T22:35:16-08:00 (1797143716)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The class instance every layout exports, and the plain twin the expected answers come from. One member
 * of each kind the rows read: a data object with no function in it, a nested one, an object holding a function, a list,
 * a string, a `Map`, a method, a getter and a method that reads a private field.
 * @module api_test_instance_member_nodes.lib.instance
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The class the layouts instantiate.
 */
class K {
	box = { s: "SECRET" };
	nested = { in: { x: 1 } };
	hoc = {
		fn() {
			return "hoc";
		}
	};
	list = [1, 2, 3];
	str = "S";
	map = new Map([["k", 1]]);
	fn = function () {
		return "fn";
	};
	#secret = "PRIVATE";
	m() {
		return "m";
	}
	get g() {
		return this.box;
	}
	readPrivate() {
		return this.#secret;
	}
	/**
	 * Returns its receiver, so a call that hands a foreign `this` over is seen in what comes back.
	 * @returns {*} The receiver the call ran with.
	 */
	who() {
		return this;
	}
	/**
	 * Replaces the box field, so a node kept per member and not per value would miss the new value.
	 */
	swap() {
		this.box = { s: "SWAPPED" };
	}
	/**
	 * Calls another api leaf, so that leaf's `metadata.caller()` names this member's full path.
	 * @returns {Promise<*>} What the leaf answers.
	 */
	hop() {
		return self.hop.target();
	}
}

/**
 * A fresh instance of the class.
 * @returns {K} The instance.
 */
export function makeK() {
	return new K();
}

/**
 * The plain twin: an object with the same members, no prototype of its own. The rows run the same reads on it and on a
 * layout's node, so the twin's answers are the expected ones.
 * @returns {object} The twin.
 */
export function makePlain() {
	return {
		box: { s: "SECRET" },
		nested: { in: { x: 1 } },
		hoc: {
			fn() {
				return "hoc";
			}
		},
		list: [1, 2, 3],
		str: "S",
		map: new Map([["k", 1]]),
		fn() {
			return "fn";
		},
		m() {
			return "m";
		},
		get g() {
			return this.box;
		},
		readPrivate() {
			return "PRIVATE";
		},
		/**
		 * Returns its receiver, so a call that hands a foreign `this` over is seen in what comes back.
		 * @returns {*} The receiver the call ran with.
		 */
		who() {
			return this;
		},
		/**
		 * Replaces the box field, so a node kept per member and not per value would miss the new value.
		 */
		swap() {
			this.box = { s: "SWAPPED" };
		},
		/**
		 * Calls another api leaf, so that leaf's `metadata.caller()` names this member's full path.
		 * @returns {Promise<*>} What the leaf answers.
		 */
		hop() {
			return self.hop.target();
		}
	};
}
