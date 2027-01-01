/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/tp.mjs
 *	@Date: 2026-12-28T04:11:50-08:00 (1798459910)
 *	@Author: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:13-08:00 (1798824793)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The `tp` module of the member-descriptor fixture: its default export is the module's own Proxy with a `get` and a
 * `getOwnPropertyDescriptor` trap, so a row can pin which traps one read of a member runs. The traps append to a log
 * held under a global symbol, so a probe reads it without a second instance of the module.
 */

/** The target the module's Proxy fronts. */
const target = { a: 1 };

/** The traps the module's Proxy ran, in order, as `get:<key>` and `desc:<key>`. */
const seen = [];

/** The log of the traps the module's Proxy ran. @returns {string} The log. */
export const trapLog = () => seen.join(",");

globalThis[Symbol.for("t2482.tpTrap")] = seen;

export default new Proxy(target, {
	get(t, k, r) {
		seen.push("get:" + String(k));
		return Reflect.get(t, k, r);
	},
	getOwnPropertyDescriptor(t, k) {
		seen.push("desc:" + String(k));
		return Reflect.getOwnPropertyDescriptor(t, k);
	}
});
