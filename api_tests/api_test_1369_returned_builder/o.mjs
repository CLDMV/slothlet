/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_builder/o.mjs
 *	@Date: 2026-12-25T10:30:19-08:00 (1798223419)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T10:30:19-08:00 (1798223419)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Thenables whose later settlements, members and shape the hand-out rows compare with plain JavaScript (#1369).
 * @module api_tests/api_test_1369_returned_builder/o
 */

/**
 * The record every thenable here settles with: a new one each time.
 * @returns {{user: string, secret: string}} The record.
 * @private
 */
const record = () => ({ user: "u", secret: "s" });

/**
 * A thenable that resolves a new record at every call of its `then`.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * await api.o.row();
 */
export function row() {
	return {
		then(resolve) {
			resolve(record());
		}
	};
}

/**
 * A thenable that rejects with what it is given at every call of its `then`.
 * @param {*} reason - The rejection reason.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * await api.o.rejecting(new Error("x"));
 */
export function rejecting(reason) {
	return {
		then(_resolve, reject) {
			reject(reason);
		}
	};
}

/**
 * A thenable that resolves how many times its `then` has been called.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * await api.o.counting(); // 1
 */
export function counting() {
	let calls = 0;
	return {
		then(resolve) {
			resolve(++calls);
		}
	};
}

/**
 * An object whose `then` getter answers no function: it is what an `await` of it settles with.
 * @returns {{v: number, then: undefined}} The object.
 * @public
 * @example
 * await api.o.odd();
 */
export function odd() {
	return {
		v: 1,
		get then() {
			return undefined;
		}
	};
}

/**
 * A thenable whose `then` getter answers on its first read and throws on every later one.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * await api.o.getterOnce();
 */
export function getterOnce() {
	let reads = 0;
	return {
		get then() {
			if (++reads > 1) throw new Error("second read");
			return (resolve) => resolve(record());
		}
	};
}

/**
 * A thenable whose `then` resolves on its first call and throws on every later one.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * await api.o.thenOnce();
 */
export function thenOnce() {
	let calls = 0;
	return {
		then(resolve) {
			if (++calls > 1) throw new Error("second call");
			resolve(record());
		}
	};
}

/**
 * A thenable whose `then` calls its callback and then throws.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * await api.o.resolvesAndThrows();
 */
export function resolvesAndThrows() {
	return {
		then(resolve) {
			resolve(record());
			throw new Error("after resolve");
		}
	};
}

/**
 * A thenable with a data member and an accessor that reads its receiver.
 * @returns {{a: number, me: object, then: function}} The thenable.
 * @public
 * @example
 * api.o.open().a; // 1
 */
export function open() {
	return {
		a: 1,
		get me() {
			return this;
		},
		then(resolve) {
			resolve("open");
		}
	};
}

/**
 * The private state of the old-style class below, kept by instance.
 * @type {WeakMap<object, Array<*>>}
 * @private
 */
const ITEMS = new WeakMap();

/**
 * A class written as a function, with its private state in a `WeakMap`.
 * @private
 */
function Queue() {
	ITEMS.set(this, []);
}
Queue.prototype.push = function push(item) {
	ITEMS.get(this).push(item);
	return this;
};
Queue.prototype.size = function size() {
	return ITEMS.get(this).length;
};
Queue.prototype.then = function then(resolve) {
	resolve(ITEMS.get(this).length);
};

/**
 * A new instance of the function-written class.
 * @returns {object} The instance.
 * @public
 * @example
 * api.o.queue().push(1).size(); // 1
 */
export function queue() {
	return new Queue();
}
