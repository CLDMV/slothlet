/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_run/lib.mjs
 *	@Date: 2026-12-13T16:52:36-08:00 (1797209556)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T23:07:35-08:00 (1797232055)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared module for the own-Proxy run rows: a logging Proxy maker, the target shapes, and the instance and
 * plain-object accessor shapes the run-view rows write.
 * @module api_test_own_proxy_run/lib
 */

export const calls = (globalThis.PXCALLS ??= []);

const T = (globalThis.PXT ??= {});

const names = ["set", "defineProperty", "deleteProperty", "setPrototypeOf", "preventExtensions"];

/**
 * A Proxy whose write-shaped traps are logged, so a row can tell the traps were never asked.
 * @param {string} id - The key the target is kept under on `globalThis.PXT`, for the rows' state checks.
 * @param {*} t - The target.
 * @param {object} [over] - Trap overrides.
 * @returns {Proxy} The logged Proxy.
 */
export const logged = (id, t, over = {}) => {
	T[id] = t;
	return new Proxy(t, {
		...Object.fromEntries(
			names.map((n) => [
				n,
				(...a) => {
					calls.push(n);
					// The set trap forwards without the receiver: a receiver kept would have the engine define the
					// data property on it, asking the receiver's defineProperty trap beside the set.
					return n === "set" ? Reflect.set(...a.slice(0, 3)) : Reflect[n](...a);
				}
			])
		),
		...over
	});
};

/**
 * The target of the module-Proxy node: two data members and an accessor pair.
 * @returns {object} The target.
 */
export const obj = () => ({
	n: 0,
	b: 0,
	set put(v) {
		this.b = v;
	},
	get v() {
		return this.b;
	}
});

/**
 * The plain-object accessor shape: the accessors are the object's own, the backing member beside them.
 * @returns {object} The object.
 */
export const plainShape = () => ({
	d: 1,
	store: 1,
	get sx() {
		return this.store;
	},
	set sx(value) {
		this.store = value;
	},
	set so(value) {
		this.store = value;
	}
});

/**
 * The class behind the instance accessor shape: the accessors live on the prototype, the backing member is the
 * instance's own.
 */
export class Holder {
	d = 1;
	store = 1;

	get sx() {
		return this.store;
	}

	set sx(value) {
		this.store = value;
	}

	set so(value) {
		this.store = value;
	}
}

/**
 * The class behind the Proxy-over-instance shape: one accessor pair on the prototype, the backing member the
 * instance's own.
 */
export class Side {
	constructor() {
		this.store = 1;
	}

	get side() {
		return this.store;
	}

	set side(value) {
		this.store = value;
	}
}
