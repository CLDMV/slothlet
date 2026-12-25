/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/described-member.mjs
 *	@Date: 2026-12-25T13:57:08-08:00 (1798235828)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T13:57:08-08:00 (1798235828)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a description of a member tells a reader, and what the object it is checked against holds for every
 * reader: one answer for the forms of `self`, a run's views and a kept view (#1739). Internal.
 * @module @cldmv/slothlet/helpers/described-member
 * @internal
 */
import { NativeObject, Objects, Reflect } from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
checkFrameworkScript();

/**
 * No options: an object that inherits nothing, so nothing module code puts on `Object.prototype` is taken for one.
 * @private
 */
const NO_OPTIONS = Objects.freeze({ __proto__: null });

/**
 * A reader's read, and its refusal when the rules refuse it. Any other error is thrown on.
 * @template T
 * @param {function(string|symbol, *): T} read - The read. It gets the two options below, so a caller with a function of
 *   that form needs no function around it: each one is a stack frame the caller lookup has to pass.
 * @param {object} [options] - What the read is called with; an object without a prototype.
 * @param {string|symbol} [options.prop] - The member.
 * @param {*} [options.receiver] - The receiver of the read.
 * @returns {{value: T|undefined, refusal: Error|null}} What it answered, or why it was refused.
 * @internal
 */
export function tryRead(read, { prop, receiver } = NO_OPTIONS) {
	try {
		return { value: read(prop, receiver), refusal: null };
	} catch (error) {
		if (error?.code !== "PERMISSION_DENIED") throw error;
		return { value: undefined, refusal: error };
	}
}

/**
 * What a reader refused a member is told when it describes it, by what the target binds the answer to: nothing while the
 * member may be left out, the member with its value withheld while its value may still change, and the refusal itself for
 * a value the language would have reported as it is.
 * @param {object|Function} target - The object the language checks the answer against.
 * @param {string|symbol} prop - The member.
 * @param {Error} refusal - The refusal of the reader's read.
 * @returns {PropertyDescriptor|undefined} The description.
 * @throws {Error} The refusal, when the target holds the member read-only, or is closed without it.
 * @internal
 */
export function refusedDescription(target, prop, refusal) {
	const held = Reflect.getOwnPropertyDescriptor(target, prop);
	if (Reflect.isExtensible(target) && !(held && !held.configurable)) return undefined;
	if (held && "value" in held && (held.writable || held.configurable)) return { __proto__: null, ...held, value: undefined };
	throw refusal;
}

/**
 * Describe a data member for the reader asking, by its own read. A `shape` that is not configurable is fixed on the
 * target first, as the language requires: writable, it is held as `undefined` for everyone and described with what each
 * reader's read answers; read-only, its value is held only once a reader allowed it has read it, and every later reader
 * is still checked. An object is never held read-only, since it is one reader's view of it: the member is described
 * configurable then.
 * @param {object|Function} target - The object the language checks the answer against.
 * @param {string|symbol} prop - The member.
 * @param {PropertyDescriptor} shape - Its attributes, for a member the target does not hold fixed.
 * @param {function(string|symbol, *): *} read - The reader's read of the member (see {@link tryRead}).
 * @param {object} [options] - Further options; an object without a prototype.
 * @param {*} [options.receiver] - The receiver of the read.
 * @returns {PropertyDescriptor|undefined} The description, or undefined when the member is left out.
 * @throws {Error} The read's refusal, when the member cannot be left out or withheld (see {@link refusedDescription}).
 * @internal
 *
 * @example
 * describeForReader(shell, "limit", { writable: true, enumerable: true, configurable: false }, () => read("limit"));
 * // { value: 5, writable: true, … } to a reader allowed it, { value: undefined, writable: true, … } to one refused
 */
export function describeForReader(target, prop, shape, read, { receiver } = NO_OPTIONS) {
	const held = Reflect.getOwnPropertyDescriptor(target, prop);
	const open = Reflect.isExtensible(target);
	const fixed = held !== undefined && !held.configurable;
	// An accessor the target is bound to is described as it is: running a half of it is where its reader is checked.
	if (held !== undefined && !("value" in held) && (fixed || !open)) return held;
	const { value, refusal } = tryRead(read, { __proto__: null, prop, receiver });
	if (fixed) {
		if (refusal !== null) return refusedDescription(target, prop, refusal);
		return held.writable ? { __proto__: null, ...held, value } : held;
	}
	const described = {
		__proto__: null,
		value,
		writable: shape.writable === true,
		enumerable: shape.enumerable === true,
		configurable: shape.configurable !== false
	};
	if (!described.configurable && open) {
		if (described.writable) Reflect.defineProperty(target, prop, { __proto__: null, ...described, value: undefined });
		else if (refusal !== null) throw refusal;
		else if (value === NativeObject(value)) described.configurable = true;
		else Reflect.defineProperty(target, prop, described);
	}
	return refusal === null ? described : refusedDescription(target, prop, refusal);
}
