/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_handed_in/ns/ns.mjs
 *	@Date: 2026-12-20T02:27:11-08:00 (1797762431)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:19-08:00 (1797784759)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that keeps the object `giver` hands it in a plain array, in a Proxy array of its own and as a
 * member of an object, each held as a data member and answered by a getter.
 * @module api_tests/api_test_getter_handed_in/ns/ns
 */

/** The plain array the handed object is pushed onto. */
const karr = [];

/** The module's own Proxy over an array the handed object is pushed onto. */
const kparr = new Proxy([], {});

/** The object the handed object is set on as `o`. */
const kobj = {};

/** The default export: each holder as a data member and as a getter's answer. */
const exp = {
	karr,
	kparr,
	kobj,
	get gkarr() {
		return karr;
	},
	get gkparr() {
		return kparr;
	},
	get gkobj() {
		return kobj;
	},
	/**
	 * Keep an object handed in: push it onto both arrays and set it on the object.
	 * @param {object} handed - The object.
	 * @returns {number} How many objects the arrays hold.
	 */
	keep(handed) {
		karr.push(handed);
		kparr.push(handed);
		exp.kobj.o = handed;
		return karr.length;
	}
};

export default exp;
