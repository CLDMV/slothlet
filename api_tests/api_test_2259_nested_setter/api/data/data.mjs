/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2259_nested_setter/api/data/data.mjs
 *	@Date: 2026-12-23T00:44:49-08:00 (1798015489)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T01:44:14-08:00 (1798019054)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module exporting objects whose accessors it deletes or replaces on a call into its file, and the
 * functions the runs call it with.
 */
import { self } from "@cldmv/slothlet/runtime";
import { makeValues, reAdd, stateOf, takeDown } from "../../lib/values.mjs";

const values = makeValues();

export const acc = values.acc;
export const so = values.so;
export const gd = values.gd;
export const rp = values.rp;
export const rso = values.rso;
export const go = values.go;
export const ro = values.ro;
export const fz = values.fz;
export const keep = values.keep;
export const kg = values.kg;
export const del = values.del;
export const plain = values.plain;

/**
 * The call into the file that deletes and replaces the accessors.
 * @returns {void}
 */
export function tear() {
	takeDown(values);
}

/**
 * The call that gives `acc` a new accessor.
 * @returns {void}
 */
export function readd() {
	reAdd(values);
}

/**
 * A read into the file, which changes nothing.
 * @returns {number} What `acc`'s store holds.
 */
export function peek() {
	return values.acc.store;
}

/**
 * What the module's own values hold now.
 * @returns {object} Their state.
 */
export function raw() {
	return stateOf(values);
}

/**
 * A module write through its own `self`.
 * @param {string} name - The member.
 * @param {number} value - The value.
 * @returns {void}
 */
export function write(name, value) {
	self.data[name].p = value;
}

/**
 * A module write through `Reflect.set` on its own `self`.
 * @param {string} name - The member.
 * @param {number} value - The value.
 * @returns {boolean} Whether it was made.
 */
export function reflect(name, value) {
	return Reflect.set(self.data[name], "p", value);
}

/**
 * A module write made from a timer.
 * @param {string} name - The member.
 * @param {number} value - The value.
 * @returns {Promise<void>} Settles once the write was made.
 */
export function later(name, value) {
	return new Promise((resolve, reject) => {
		setTimeout(() => {
			try {
				self.data[name].p = value;
				resolve();
			} catch (error) {
				reject(error);
			}
		}, 2);
	});
}
