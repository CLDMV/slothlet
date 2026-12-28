/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/descriptor-resolve.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T19:09:13-08:00 (1797822553)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The one place a definition, an assignment or a deletion is applied to what stands.
 *
 * @description
 * A member's change is worked out the way plain JavaScript's `[[DefineOwnProperty]]` and `[[Set]]` work it out: the
 * attributes the change names decide, the ones it leaves come from the member that stands, a change of kind over a
 * member that stands fixed (`configurable: false`) is refused, and an assignment changes only the value — on an
 * accessor it runs its setter and the member stands as it is. Nothing runs and nothing is read through a getter: the
 * member that stands is answered by the caller, which reads it off descriptors.
 *
 * The resolver answers the member as the change leaves it — a full descriptor, or null when the change deletes it or
 * the member stands absent — or {@link REFUSED} when plain JavaScript refuses the change. A run's record holds this
 * answer, one per key, as the step is recorded (see `run.entries` in `handlers/unified-wrapper/run`), so the record is
 * the member as the run's changes left it with no earlier step replayed to read it.
 *
 * @module src/lib/helpers/descriptor-resolve
 */

import { Symbol } from "#helpers/intrinsics";

/**
 * The answer {@link resolveDescriptor} returns when plain JavaScript refuses the change: the member that stands takes
 * none of it, and nothing is recorded for it.
 * @type {symbol}
 */
export const REFUSED = Symbol("slothlet.descriptor-refused");

/**
 * Whether two values are the same value, as a definition's attributes are compared with what the member holds.
 * @param {*} left - The first value.
 * @param {*} right - The second value.
 * @returns {boolean} True when they are the same value.
 */
const sameValue = (left, right) => (left === right ? left !== 0 || 1 / left === 1 / right : left !== left && right !== right);

/**
 * Apply one change — a definition (`{ op: "define", descriptor }`), an assignment (`{ op: "set", value }`) or a
 * deletion (`{ op: "delete" }`) — to the member that stands, the way plain JavaScript applies it to an ordinary
 * object.
 *
 * A definition names the attributes it decides and leaves the rest to the member that stands; one naming neither a
 * value, a writability nor an accessor half keeps the member as it stands (a new one is then data with the defaults).
 * A change of kind — data to accessor or the other way — is refused over a member that stands fixed, and so is any
 * attribute or value it would move there. An assignment over an accessor whose setter is a function runs that setter
 * (the caller runs it — nothing runs here) and leaves the member as it is; over data it takes the value and keeps the
 * attributes; on a member that stands absent it makes one anew, as an assignment makes it. A deletion over a member
 * that stands fixed is refused, and over one that stands absent is none.
 *
 * Extensibility is not answered here: a caller that decides a new member on a closed container refuses it before it
 * asks (see the run's closed-node paths).
 *
 * @param {function(): object|null} stand - Answers the member as it stands now: a full descriptor, or null when none
 *   stands. Asked once, so the answer is what stood when the change is applied.
 * @param {object} change - The change: `op` with `value` for an assignment or `descriptor` for a definition.
 * @returns {object|null|symbol} The member as the change leaves it — a full descriptor, or null when the change
 *   deletes it or it stands absent — or {@link REFUSED} when plain JavaScript refuses it.
 */
export function resolveDescriptor(stand, change) {
	const current = stand();
	if (change.op === "delete") {
		if (current === null) return null;
		if (current.configurable === false) return REFUSED;
		return null;
	}
	if (change.op === "set") {
		if (current === null) {
			return {
				__proto__: null,
				value: change.value,
				writable: true,
				enumerable: true,
				configurable: true
			};
		}
		if ("value" in current) {
			if (current.writable === false) return REFUSED;
			return { __proto__: null, ...current, value: change.value };
		}
		// An accessor: its setter runs and the member stands as it is. One with no setter refuses the write.
		if (typeof current.set !== "function") return REFUSED;
		return current;
	}
	const given = change.descriptor ?? {};
	const givenAccessor = "get" in given || "set" in given;
	if (current === null) {
		// A new member takes the defaults: undefined value or half, false for the rest.
		return givenAccessor
			? {
					__proto__: null,
					get: given.get,
					set: given.set,
					enumerable: given.enumerable === true,
					configurable: given.configurable === true
				}
			: {
					__proto__: null,
					value: given.value,
					writable: given.writable === true,
					enumerable: given.enumerable === true,
					configurable: given.configurable === true
				};
	}
	const currentAccessor = !("value" in current);
	if (current.configurable === false) {
		// What the member that stands fixed takes: the same kind with the attributes and value it holds, a definition
		// naming none of them, and a writability it lowers. Anything else plain JavaScript refuses.
		if (given.configurable === true) return REFUSED;
		if ("enumerable" in given && given.enumerable !== current.enumerable) return REFUSED;
		if (givenAccessor && currentAccessor) {
			if (("get" in given && !sameValue(given.get, current.get)) || ("set" in given && !sameValue(given.set, current.set))) return REFUSED;
		} else if (givenAccessor !== currentAccessor && !(!givenAccessor && !("value" in given) && !("writable" in given))) {
			return REFUSED;
		} else if (!currentAccessor && current.writable === false) {
			if (given.writable === true) return REFUSED;
			if ("value" in given && !sameValue(given.value, current.value)) return REFUSED;
		}
	}
	const madeAccessor = givenAccessor || (currentAccessor && !("value" in given) && !("writable" in given));
	const pick = (name) => (name in given ? given[name] : current[name]);
	return madeAccessor
		? {
				__proto__: null,
				get: pick("get"),
				set: pick("set"),
				enumerable: pick("enumerable"),
				configurable: pick("configurable")
			}
		: {
				__proto__: null,
				value: pick("value"),
				writable: pick("writable"),
				enumerable: pick("enumerable"),
				configurable: pick("configurable")
			};
}
