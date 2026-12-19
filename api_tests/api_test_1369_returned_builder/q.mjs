/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_builder/q.mjs
 *	@Date: 2026-12-18T05:48:00-08:00 (1797601680)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T22:37:29-08:00 (1797662249)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module `q` for the call-returned-thenable tests (#1369). Every leaf returns an object
 * with a `then` and members of its own, as the issue's builder repro does. Each leaf takes an optional
 * `order` array the test reads to pin when the thenable's `then` (and, for the getter, the read of
 * `then`) runs relative to the call's return. The native-Promise control is a leaf of this module
 * (`q/native`); the two deferral leaves (`getter/thenable`, `async/leaf`) live in their own file
 * modules beside `q`.
 *
 * @module api_tests/api_test_1369_returned_builder/q
 */

/**
 * A hand-written thenable with a method of its own: `.where()` chains, `then` settles 1.
 * @param {Array<string>} [order] - When given, `then` records its run in it.
 * @returns {{where: function(): *, then: function}} The thenable.
 * @public
 * @example
 * await api.q.own(); // 1
 */
export function own(order) {
	return {
		where() {
			return this;
		},
		then(resolve) {
			if (order) order.push("then");
			resolve(1);
		}
	};
}

/**
 * A builder: chaining members, a `started` flag the test reads before and after the await, and a
 * `then` that starts the query (records "query") and resolves its rows.
 * @param {Array<string>} [order] - When given, the query start is recorded in it.
 * @returns {{started: boolean, where: function, limit: function, then: function}} The builder.
 * @public
 * @example
 * const rows = await api.q.rows().where("id", 1).limit(10); // ["r1", "r2"]
 */
export function rows(order) {
	const builder = {
		started: false,
		where(___clause) {
			return builder;
		},
		limit(___n) {
			return builder;
		},
		then(resolve) {
			if (order) order.push("query");
			builder.started = true;
			resolve(["r1", "r2"]);
		}
	};
	return builder;
}

/**
 * A thenable resolving a plain value.
 * @param {*} value - The value to resolve with.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * await api.q.value(2); // 2
 */
export function value(value) {
	return {
		then(resolve) {
			resolve(value);
		}
	};
}

/**
 * A thenable that rejects with the reason it is handed.
 * @param {*} reason - The rejection reason.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * await expect(api.q.rejects(reason)).rejects.toBe(reason);
 */
export function rejects(reason) {
	return {
		then(_resolve, reject) {
			reject(reason);
		}
	};
}

/**
 * A thenable whose `then` never calls back.
 * @returns {{then: function}} The thenable.
 * @public
 */
export function never() {
	return {
		then() {}
	};
}

/**
 * A native Promise result, for the control row.
 * @param {*} value - The value to resolve with.
 * @returns {Promise<*>} The promise.
 * @public
 */
export function native(value) {
	return Promise.resolve(value);
}

/**
 * A thenable built as a class instance, so `constructor` is a real class with a name of its own (#1369).
 * @returns {B} The instance.
 * @public
 * @example
 * api.q.klass().constructor.name; // "B"
 */
export function klass() {
	return new B();
}

/**
 * The class `q.klass` instantiates: `where` chains, `then` settles the class's name.
 * @private
 */
class B {
	/**
	 * Chain, returning the instance, as the builder does.
	 * @returns {B} The instance.
	 */
	where() {
		return this;
	}

	/**
	 * Settle with the class's name.
	 * @param {Function} resolve - Fulfilment callback.
	 */
	then(resolve) {
		resolve("B");
	}
}
