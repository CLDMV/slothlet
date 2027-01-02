/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_builder/q.mjs
 *	@Date: 2026-12-18T05:48:00-08:00 (1797601680)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T11:02:23-08:00 (1798225343)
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
 * A thenable whose `then` returns a promise that rejects, and calls neither callback.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * api.q.neverRejects().then(ok, fail); // returns a promise that rejects "unseen"; neither callback runs
 */
export function neverRejects() {
	return {
		then(onFulfilled) {
			return Promise.reject(new Error("unseen")).then(onFulfilled);
		}
	};
}

/**
 * A thenable whose `then` throws before it calls back.
 * @returns {{then: function}} The thenable.
 * @public
 * @example
 * api.q.thenThrows().then(ok, fail); // throws "then threw"
 */
export function thenThrows() {
	return {
		then() {
			throw new Error("then threw");
		}
	};
}

/**
 * The thenable the module holds: every call hands back the same one.
 * @type {{then: function}}
 * @private
 */
const HELD_THENABLE = {
	then(resolve) {
		resolve("held");
	}
};

/**
 * The thenable the module holds.
 * @returns {{then: function}} The held thenable.
 * @public
 * @example
 * api.q.heldThenable() === api.q.heldThenable(); // true with no hook on the leaf
 */
export function heldThenable() {
	return HELD_THENABLE;
}

/**
 * A thenable whose methods close it to new keys and delete one of its keys.
 * @returns {{a: number, b: number, close: function, drop: function, then: function}} The thenable.
 * @public
 * @example
 * const made = api.q.closable(); made.close(); made.drop("b"); Object.keys(made); // no "b"
 */
export function closable() {
	return {
		a: 1,
		b: 2,
		close() {
			Object.preventExtensions(this);
		},
		drop(key) {
			delete this[key];
		},
		then(resolve) {
			resolve("closable");
		}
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
 * A thenable whose `then` is a getter that does not answer a function: the object itself is what plain JS
 * settles on, its `then` answers the real value, and the call's reactions run once, at the read.
 * @param {Array<string>} [order] - When given, each read of `then` is recorded in it.
 * @returns {{then: number}} The object.
 * @public
 * @example
 * const made = api.q.plain();
 * typeof made.then; // "number"
 * await made; // the object itself
 */
export function plain(order) {
	return {
		get then() {
			if (order) order.push("read-then");
			return 42;
		}
	};
}

/**
 * A builder that answers `then` from its own get trap: a Proxy with no `then` anywhere a descriptor
 * answers, so it is classified like any object and handed back as it is — its `then` is read at the
 * await, as plain JS reads it (#1369).
 * @param {Array<string>} [order] - When given, the read and the run of `then` are recorded in it.
 * @returns {Proxy} The builder.
 * @public
 * @example
 * await api.q.proxied(); // "proxied"
 */
export function proxied(order) {
	return new Proxy(
		{},
		{
			get(target, key) {
				if (key === "then") {
					if (order) order.push("read-then");
					return (resolve) => {
						if (order) order.push("then");
						resolve("proxied");
					};
				}
				return Reflect.get(target, key, target);
			}
		}
	);
}

/**
 * A builder whose `where` method the object replaces between the hand-out's reads: the hand-out answers
 * the replacement, as plain JS reads the member live.
 * @returns {{where: function(): string, then: function}} The builder.
 * @public
 * @example
 * const made = api.q.swapped();
 * made.where(); // "first"
 * await made; // "swapped"
 * made.where(); // "second"
 */
export function swapped() {
	const made = {
		where() {
			return "first";
		},
		then(resolve) {
			made.where = () => "second";
			resolve("swapped");
		}
	};
	return made;
}

/**
 * A builder frozen after it was made, so its own `where` is a read-only, non-configurable own property the
 * view hands on as it is (the engine's invariant).
 * @returns {{where: function(): string, then: function}} The builder.
 * @public
 * @example
 * const made = api.q.frozen();
 * made.where(); // "frozen"
 */
export function frozen() {
	const made = {};
	Object.defineProperty(made, "where", {
		value: () => "frozen",
		writable: false,
		configurable: false,
		enumerable: true
	});
	made.then = (resolve) => resolve("frozen");
	return made;
}

/**
 * A builder whose `helper` member is a plain function with a property of its own: the hand-out hands it on
 * as it is, own properties and all.
 * @returns {{helper: function, then: function}} The builder.
 * @public
 * @example
 * const made = api.q.fnMember();
 * made.helper.marker; // "mine"
 */
export function fnMember() {
	const helper = function helper() {
		return "helped";
	};
	helper.marker = "mine";
	return { helper, then: (resolve) => resolve("helped") };
}

/**
 * A builder whose `Klass` member is a class: the hand-out hands it on constructible, as plain JS reads it.
 * @returns {{Klass: Function, then: function}} The builder.
 * @public
 * @example
 * const made = api.q.klassMember();
 * new made.Klass().tag; // "made"
 */
export function klassMember() {
	const made = {
		then: (resolve) => resolve("made")
	};
	made.Klass = class Named {
		constructor() {
			this.tag = "made";
		}
	};
	return made;
}

/**
 * A builder with `catch` and `finally` members of its own, which answer instead of the call's reactions.
 * @param {Array<string>} [order] - When given, the run of each member and of `then` is recorded in it.
 * @returns {{catch: function, finally: function, then: function}} The builder.
 * @public
 * @example
 * const made = api.q.withCatch();
 * made.catch(() => {}); // "caught"
 * made.finally(() => {}); // "finished"
 */
export function withCatch(order) {
	return {
		catch(___onRejected) {
			if (order) order.push("catch");
			return "caught";
		},
		finally(___onFinally) {
			if (order) order.push("finally");
			return "finished";
		},
		then(resolve) {
			if (order) order.push("then");
			resolve("settled");
		}
	};
}

/**
 * A builder whose `next` method returns a new object, which no reaction of the call runs for.
 * @param {Array<string>} [order] - When given, the run of `then` is recorded in it.
 * @returns {{next: function, then: function}} The builder.
 * @public
 * @example
 * const made = api.q.fresh();
 * made.next().fresh; // true
 */
export function fresh(order) {
	const made = {
		next() {
			return { fresh: true };
		},
		then(resolve) {
			if (order) order.push("then");
			resolve("settled");
		}
	};
	return made;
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
 * A Proxy the module holds, with no `then` anywhere: every call hands back the same one, so `===` tells a
 * hand-out from a new value (#1369).
 * @type {Proxy<object>}
 * @private
 */
const HELD_PROXY = new Proxy({ tag: "proxy" }, {});

/**
 * The Proxy the module holds.
 * @returns {Proxy<object>} The held Proxy.
 * @public
 * @example
 * api.q.heldProxy() === api.q.heldProxy(); // true
 */
export function heldProxy() {
	return HELD_PROXY;
}

/**
 * The class `q.heldInstance` instantiates: a member of its own, no `then`.
 * @private
 */
class C {
	constructor() {
		this.tag = "held";
	}
}

/**
 * A class instance the module holds, with no `then` anywhere: every call hands back the same one, so `===`
 * tells a hand-out from a new value (#1369).
 * @type {C}
 * @private
 */
const HELD_INSTANCE = new C();

/**
 * The class instance the module holds.
 * @returns {C} The held instance.
 * @public
 * @example
 * api.q.heldInstance() === api.q.heldInstance(); // true
 */
export function heldInstance() {
	return HELD_INSTANCE;
}

/**
 * A builder whose `where` method carries a property of its own: the hand-out hands the method back running
 * on the object, so its own properties answer, as plain JS reads them on the method (#1369).
 * @returns {{where: function(): *, then: function}} The builder.
 * @public
 * @example
 * const made = api.q.methodMarked();
 * made.where.marker; // "mine"
 */
export function methodMarked() {
	const made = {
		where() {
			return this;
		},
		then(resolve) {
			resolve("settled");
		}
	};
	made.where.marker = "mine";
	return made;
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
