/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/fixed-prototype.mjs
 *	@Date: 2026-12-23T22:37:29-08:00 (1798094249)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T08:43:31-08:00 (1798217011)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview How a form of `self` describes a function root's `prototype`: one answer for every form (#1656, #1739).
 * @module @cldmv/slothlet/helpers/fixed-prototype
 * @internal
 */
import { Objects, Reflect, WeakSet, WeakSetMethods } from "#helpers/intrinsics";
import { describeForReader } from "#helpers/described-member";
import { checkFrameworkScript } from "#helpers/framework-hashes";
checkFrameworkScript();

/**
 * Whether a form's target holds the `prototype` fixed.
 * @param {object} target - The form's target.
 * @returns {boolean} True when it does.
 * @internal
 */
export function holdsPrototypeFixed(target) {
	return Reflect.getOwnPropertyDescriptor(target, "prototype")?.configurable === false;
}

/**
 * The targets of the `self` forms made for one instance's files, across the runtime layers: only such a form's target
 * holds a function root's `prototype` fixed from the first description (#1656). The shared form the host's code and
 * every file no instance owns read is never registered, and holds none.
 * @type {WeakSet<Function>}
 * @private
 */
const SELF_FORM_TARGETS = new WeakSet();

/**
 * Record a `self` form's target as one made for one instance's files, which holds a function root's `prototype` fixed
 * from the first description (#1656).
 * @param {Function} target - The form's bound target.
 * @returns {void}
 * @internal
 */
export function selfFormTarget(target) {
	WeakSetMethods.add(SELF_FORM_TARGETS, target);
}

/**
 * Whether the surface holds a function root's `prototype` fixed: the target itself holds one, or it is a `self` form
 * made for one instance's files, which holds the root's from the first description (#1656). One answer for every layer
 * and every trap that asks it.
 * @param {object|Function} target - The trap's target.
 * @returns {boolean} True when the `prototype` member is described as fixed.
 * @internal
 */
export function holdsSelfPrototypeFixed(target) {
	return holdsPrototypeFixed(target) || WeakSetMethods.has(SELF_FORM_TARGETS, target);
}

/**
 * A function root's `prototype`, as a function holds it: writable, and neither enumerable nor configurable.
 * @type {PropertyDescriptor}
 * @private
 */
const FIXED_PROTOTYPE = Objects.freeze({ __proto__: null, writable: true, enumerable: false, configurable: false });

/**
 * Describe the root's `prototype` fixed, the target taking it first (see {@link describeForReader}).
 * @param {object} target - The form's own target.
 * @param {function(): boolean} fixed - Whether the instance's own root holds it fixed. Asked before the read, and only
 *   while the target does not hold it: the reader's read is the last thing that decides.
 * @param {function(): *} read - The reader's read of it, as its `get` gives it, made here.
 * @returns {object|null} The description, or null when the member is described as any other.
 * @internal
 */
export function describeFixedPrototype(target, fixed, read) {
	if (!holdsPrototypeFixed(target) && !(Reflect.isExtensible(target) && fixed())) return null;
	return describeForReader(target, "prototype", FIXED_PROTOTYPE, read);
}

/**
 * Whether a description of a `prototype` is the fixed form the docs describe: a data member, writable, not configurable.
 * @param {PropertyDescriptor|undefined} held - The description.
 * @returns {boolean} True when it is.
 * @internal
 */
export function isFixedPrototype(held) {
	return held !== undefined && "value" in held && held.configurable === false && held.writable === true;
}

/**
 * Whether a root's own `prototype` is the fixed form the docs describe (writable, not configurable): the one a
 * function root holds, whose description a denied reader's read answers with the value withheld (#1739).
 * @param {object} own - The root the reader reads.
 * @returns {boolean} True when it is.
 * @internal
 */
export function holdsOwnPrototypeFixed(own) {
	// No reader stands for the read when there is no root: the own `prototype` is not the fixed one then.
	if (own === undefined || own === null) return false;
	return isFixedPrototype(Reflect.getOwnPropertyDescriptor(own, "prototype"));
}

/**
 * Whether a definition of the `prototype` is one a target holding it fixed cannot stand for.
 * @param {object} target - The form's own target.
 * @param {string|symbol} prop - The member defined.
 * @param {object} descriptor - The definition.
 * @returns {boolean} True when the form refuses it.
 * @internal
 */
export function refusesPrototypeDefinition(target, prop, descriptor) {
	if (prop !== "prototype" || !holdsPrototypeFixed(target)) return false;
	return (
		descriptor.configurable === true ||
		descriptor.enumerable === true ||
		descriptor.writable === false ||
		"get" in descriptor ||
		"set" in descriptor
	);
}
