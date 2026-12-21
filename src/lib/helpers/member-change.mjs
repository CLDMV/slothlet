/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/member-change.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T15:46:08-08:00 (1797810368)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Whether a change code made left a member of a node different, for the write record.
 * @module @cldmv/slothlet/helpers/member-change
 * @internal
 */
import { Objects } from "#helpers/intrinsics";

/**
 * Whether the attributes of a member that stays there changed in a way the write record keeps: `enumerable` changed, or
 * `writable` or `configurable` changed while the member stays configurable. A member made non-configurable (`freeze`,
 * `seal`, a definition closing it) is a closing, and the record does not keep a closing.
 * @param {PropertyDescriptor|null|undefined} before - The member as the node held it before the change.
 * @param {PropertyDescriptor|null|undefined} after - The member as the node holds it after.
 * @param {boolean} [beforeWritable] - Whether the member took a write before, when that is not what `before` holds (a node reports
 *   a member read-only from what code defined, not from its own store).
 * @returns {boolean} True when an attribute the record keeps changed.
 * @example
 * attributesChanged({ value: 1, writable: true, enumerable: true, configurable: true }, { value: 1, writable: true, enumerable: false, configurable: true }); // true
 */
export function attributesChanged(before, after, beforeWritable = before?.writable) {
	if (before == null || after == null) return false;
	if (before.enumerable !== after.enumerable) return true;
	if (after.configurable !== true) return false;
	return beforeWritable !== after.writable || before.configurable !== after.configurable;
}

/**
 * Whether a change left a member different, as the write record counts it: its value or accessor changed (by the
 * caller's own comparison), or an attribute the record keeps did (see {@link attributesChanged}).
 * @param {PropertyDescriptor|null|undefined} before - The member as the node held it before the change.
 * @param {PropertyDescriptor|null|undefined} after - The member as the node holds it after.
 * @param {(before: PropertyDescriptor|null|undefined, after: PropertyDescriptor|null|undefined) => boolean} [sameValue] - Whether
 *   the two descriptors stand for the same value or accessor; plain identity of the value, or of the getter and setter, by default.
 * @param {boolean} [beforeWritable] - Whether the member took a write before (see {@link attributesChanged}).
 * @returns {boolean} True when the member changed.
 * @example
 * memberChanged(undefined, { value: 1, writable: true, enumerable: true, configurable: true }); // true
 */
export function memberChanged(before, after, sameValue = sameValueOrAccessor, beforeWritable = before?.writable) {
	if (before == null || after == null) return (before ?? null) !== (after ?? null);
	return !sameValue(before, after) || attributesChanged(before, after, beforeWritable);
}

/**
 * Whether two descriptors hold the same value, or the same getter and setter.
 * @param {PropertyDescriptor} before - The member before.
 * @param {PropertyDescriptor} after - The member after.
 * @returns {boolean} True when neither differs.
 * @private
 */
function sameValueOrAccessor(before, after) {
	if ("value" in before !== "value" in after) return false;
	return "value" in before ? Objects.is(before.value, after.value) : before.get === after.get && before.set === after.set;
}
