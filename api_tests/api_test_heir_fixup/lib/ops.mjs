/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_fixup/lib/ops.mjs
 *	@Date: 2026-12-12T03:20:00-08:00 (1797074400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T03:20:00-08:00 (1797074400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The objects the rows write through and the writes they make, run on nodes and on plain objects alike: the plain
 * objects' answers are the expected ones.
 * @module api_test_heir_fixup.lib.ops
 */

export const SYMBOL = Symbol.for("slothlet.test.heir.fixup.sy");

/** The state the setters change. */
export const held = { state: "untouched" };

/** A class with a setter that changes the state. */
export class Box {
	set cx(value) {
		held.state = value;
	}
}

/**
 * The object the rows write through: a data member, string-keyed and symbol-keyed setters and getter-only accessors.
 * @returns {object} The object.
 */
export function makeGate() {
	return {
		x: 7,
		set sx(value) {
			held.state = value;
		},
		set [SYMBOL](value) {
			held.state = value;
		},
		get gonly() {
			return 1;
		},
		get [Symbol.for("slothlet.test.heir.fixup.go")]() {
			return 1;
		}
	};
}

/**
 * A prototype to give an object: a setter that stores on the receiver and a read-only member.
 * @returns {object} The prototype.
 */
export function makeProto() {
	const proto = {
		set cx(value) {
			this.viaNew = value;
		}
	};
	Object.defineProperty(proto, "fz", { value: 1, writable: false, enumerable: true, configurable: true });
	return proto;
}

/**
 * Write a member through an object inheriting from `o`.
 * @param {object} o - The object.
 * @param {string|symbol} key - The member.
 * @returns {object} What it threw or that it took the write, what the heir holds of its own, and the state.
 */
export function heirWrite(o, key) {
	const heir = Object.create(o);
	let outcome = "taken";
	try {
		heir[key] = 2;
	} catch (error) {
		outcome = error.code ?? error.constructor.name;
	}
	return {
		outcome,
		own: Object.hasOwn(heir, key),
		value: Object.hasOwn(heir, key) ? heir[key] : null,
		via: heir.viaNew ?? null,
		state: held.state
	};
}
