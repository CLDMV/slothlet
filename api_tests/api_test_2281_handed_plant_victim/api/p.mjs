/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2281_handed_plant_victim/api/p.mjs
 *	@Date: 2026-12-26T19:31:11-08:00 (1798342271)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:12-08:00 (1798824852)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** How often code of the values below has run since the last reset. */
let ran = 0;

/** A handler that counts every trap a store could run. */
const counting = {};
for (const trap of ["get", "set", "has", "ownKeys", "getOwnPropertyDescriptor", "defineProperty", "getPrototypeOf", "apply"])
	counting[trap] = (...args) => {
		ran++;
		return Reflect[trap](...args);
	};

const revocable = Proxy.revocable({ v: 1 }, {});

/** A Proxy the module can revoke. */
export const revoked = revocable.proxy;

/** A live Proxy whose traps are counted. */
export const live = new Proxy({ v: 1 }, counting);

/** A plain object whose getter is named `default`. */
export const getter = {
	v: 1,
	get default() {
		ran++;
		return 2;
	}
};

/** A class whose instance has a getter named `default`. */
class Held {
	v = 1;
	get default() {
		ran++;
		return 2;
	}
}

/** An instance with a getter named `default`. */
export const instance = new Held();

/** A class whose instances a call hands out. */
class Made {
	v = 1;
}

/** An instance made by the call. */
export function make() {
	return new Made();
}

/** Revokes the revocable Proxy. */
export function revoke() {
	revocable.revoke();
}

/** Starts the count over. */
export function reset() {
	ran = 0;
}

/** How often code of the values has run since the last reset. */
export function count() {
	return ran;
}
