/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_write_child/lib/folders.mjs
 *	@Date: 2026-12-12T20:16:05-08:00 (1797135365)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T20:16:05-08:00 (1797135365)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The plain twins of the fixture's folder and node, and the write a heir of either makes. The rows run the
 * same code on the node and on the twin, so the twin's answers are the expected ones.
 * @module api_test_heir_write_child.lib.folders
 */

/**
 * The plain twin of the fixture's folder `o`: a value member, a function member and a folder member, as the files hold
 * them.
 * @returns {object} The folder.
 */
export function makeFolder() {
	return {
		alpha: 5,
		beta() {
			return "beta";
		},
		deep: { gamma: 7 }
	};
}

/**
 * The plain twin of the fixture's node `fixed.held`: a member read-only in what it holds.
 * @returns {object} The node's object.
 */
export function makeHeld() {
	const held = { open: 1 };
	Object.defineProperty(held, "locked", { value: 2, writable: false, enumerable: true, configurable: true });
	return held;
}

/**
 * Write a member through an object that inherits from `obj`, and read what each side holds after.
 * @param {object} obj - The object written through.
 * @param {string} prop - The member.
 * @param {*} [value=5] - The value written.
 * @returns {Array<*>} What the write threw or that it was taken, the heir's own member if it got one, what the object's
 *   member answers, and whether the heir holds the member of its own.
 */
export function heirWrite(obj, prop, value = 5) {
	const heir = Object.create(obj);
	let outcome = "taken";
	try {
		heir[prop] = value;
	} catch (error) {
		outcome = error.constructor.name;
	}
	return [outcome, Object.getOwnPropertyDescriptor(heir, prop)?.value, obj[prop], Object.hasOwn(heir, prop)];
}
