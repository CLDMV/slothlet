/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_readonly_through_heir/lib/writes.mjs
 *	@Date: 2026-12-11T21:15:42-08:00 (1797052542)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:15:42-08:00 (1797052542)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What an object refuses, and takes, through an object that inherits from it. The rows run the same code on
 * a node and on a plain object with the node's members, so the plain object's answers are the expected ones.
 * @module api_test_readonly_through_heir.lib.writes
 */

/**
 * The fixture's object, made anew: the node holds one and the plain twin is another.
 * @returns {object} The object.
 */
export function makeObj() {
	const obj = {
		x: 7,
		get gx() {
			return this.x;
		},
		set sx(value) {
			this.x = value;
		}
	};
	return Object.defineProperty(obj, "shipped", { value: 1, writable: false, enumerable: true, configurable: true });
}

/**
 * Write a member through an object that inherits from `obj`.
 * @param {object} obj - The object.
 * @param {string|symbol} prop - The member.
 * @returns {Array<*>} What the write threw or that it was taken, the heir's own member if it got one, what the object's
 *   member answers, and where `x` lives.
 */
function write(obj, prop) {
	const heir = Object.create(obj);
	let outcome = "taken";
	try {
		heir[prop] = 2;
	} catch (error) {
		outcome = error.constructor.name;
	}
	return [outcome, Object.getOwnPropertyDescriptor(heir, prop)?.value, obj[prop], Object.hasOwn(heir, "x"), heir.x, obj.x];
}

/**
 * Give `obj` a read-only member, a read-only symbol member, an accessor with a setter and one without, then write each,
 * and the members it came with, through objects that inherit from it.
 * @param {object} obj - The object.
 * @returns {object} What each write answered.
 */
export function report(obj) {
	const key = Symbol.for("readonly.heir");
	Object.defineProperty(obj, "ro", { value: 1, writable: false, enumerable: true, configurable: true });
	Object.defineProperty(obj, key, { value: 1, writable: false, enumerable: true, configurable: true });
	Object.defineProperty(obj, "late", {
		get() {
			return this.x;
		},
		set(value) {
			this.x = value;
		},
		enumerable: true,
		configurable: true
	});
	Object.defineProperty(obj, "getterOnly", {
		get() {
			return 1;
		},
		enumerable: true,
		configurable: true
	});
	return {
		readOnly: write(obj, "ro"),
		readOnlySymbol: write(obj, key),
		shipped: write(obj, "shipped"),
		late: write(obj, "late"),
		getterOnly: write(obj, "getterOnly"),
		writable: write(obj, "x"),
		added: write(obj, "added")
	};
}
