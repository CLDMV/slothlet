/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_receiver_kept_node/lib/ops.mjs
 *	@Date: 2026-12-12T02:00:00-08:00 (1797069600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T02:00:00-08:00 (1797069600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The writes the rows make with a receiver that is another object, run on a node and on a plain object.
 * @module api_test_receiver_kept_node.lib.ops
 */

export const SYMBOL = Symbol.for("slothlet.test.receiver.sc");

/** A class with a setter that writes the receiver. */
export class Box {
	set cx(value) {
		this.n = value;
	}
}

/**
 * The objects the writes are made with: the one written through, the receiver, and an instance of a class with a setter.
 * @returns {{a: object, b: object, c: object}} The objects.
 */
export function make() {
	const a = {
		x: 7,
		set sx(value) {
			this.n = value;
		},
		set [SYMBOL](value) {
			this.n = value;
		}
	};
	return { a, b: { y: 1 }, c: new Box() };
}

/** What each write does: `Reflect.set(obj, key, 2, receiver)`, and the object a Proxy receiver's `defineProperty`, `getOwnPropertyDescriptor` or `setPrototypeOf` trap writes. */
export const KINDS = {
	data: (o) => Reflect.set(o.a, "n", 2, o.b),
	setter: (o) => Reflect.set(o.a, "sx", 2, o.b),
	symbol: (o) => Reflect.set(o.a, SYMBOL, 2, o.b),
	class: (o) => Reflect.set(o.c, "cx", 2, o.b),
	proxy: (o) => {
		const receiver = new Proxy(
			{},
			{
				defineProperty(target, key, descriptor) {
					o.b.n = descriptor.value;
					return Reflect.defineProperty(target, key, descriptor);
				}
			}
		);
		return Reflect.set(o.a, "n", 2, receiver);
	},
	proxyDescriptor: (o) => {
		const receiver = new Proxy(
			{},
			{
				getOwnPropertyDescriptor(target, key) {
					o.b.n = 5;
					return Reflect.getOwnPropertyDescriptor(target, key);
				}
			}
		);
		return Reflect.set(o.a, "n", 2, receiver);
	},
	proxyPrototype: (o) => {
		const receiver = new Proxy(
			{},
			{
				setPrototypeOf(target, prototype) {
					o.b.n = 6;
					return Reflect.setPrototypeOf(target, prototype);
				}
			}
		);
		return Reflect.set(o.a, "__proto__", {}, receiver);
	}
};

/**
 * Make one write and say what the objects hold after it.
 * @param {string} kind - A key of KINDS.
 * @param {{a: object, b: object, c: object}} o - The objects.
 * @returns {{done: boolean, b: *, a: *, c: *}} The answer and what each object holds as `n`.
 */
export function write(kind, o) {
	const done = KINDS[kind](o);
	return { done, b: o.b.n, a: o.a.n, c: o.c.n };
}
