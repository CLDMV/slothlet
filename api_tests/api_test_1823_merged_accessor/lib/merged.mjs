/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_merged_accessor/lib/merged.mjs
 *	@Date: 2026-12-23T03:51:57-08:00 (1798026717)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T03:51:57-08:00 (1798026717)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The object a module exports whose accessors a merge moves onto another node, made fresh on each call:
 * a plain-JS twin of it that the tests run the same code on to get the expected answers.
 */

/** The key of the accessor held under a symbol. */
export const SYM = Symbol.for("slothlet.1823.merged");

/**
 * Make a fresh object and the state its setters write to.
 *
 * `keep` holds an accessor that is still there at the end; `gone` one the module's `takeDown()` deletes; `swapped` one
 * it replaces with another setter; the symbol-keyed one is deleted too. Each setter stores three times what it is
 * given, so a write the setter answered shows apart from a data write; the setter `takeDown()` puts in place of
 * `swapped`'s stores what it is given.
 *
 * @returns {{obj: object, state: object, takeDown: function(): void}} The object, its state and its teardown.
 */
export function makeMerged() {
	const state = { keep: 1, gone: 1, swapped: 1, sym: 1 };
	const obj = {
		get keep() {
			return state.keep;
		},
		set keep(value) {
			state.keep = value * 3;
		},
		get gone() {
			return state.gone;
		},
		set gone(value) {
			state.gone = value * 3;
		},
		get swapped() {
			return state.swapped;
		},
		set swapped(value) {
			state.swapped = value * 3;
		},
		get [SYM]() {
			return state.sym;
		},
		set [SYM](value) {
			state.sym = value * 3;
		}
	};
	const takeDown = () => {
		delete obj.gone;
		delete obj[SYM];
		Object.defineProperty(obj, "swapped", {
			get() {
				return state.swapped;
			},
			set(value) {
				state.swapped = value;
			},
			enumerable: true,
			configurable: true
		});
	};
	return { obj, state, takeDown };
}

/**
 * The getter two modules share: it reads the member of whatever object it runs on.
 * @returns {number} The member.
 */
export function getMe() {
	return this._me;
}

/**
 * Make a fresh object that holds the accessor: the getter is shared, the setter stores `factor` times what it is given on
 * whatever object it runs on, so the value a write leaves tells which object's setter ran.
 * @param {number} [factor=3] - What the setter multiplies by.
 * @returns {object} The object.
 */
export function makeSharedHolder(factor = 3) {
	const holder = { _me: 1 };
	Object.defineProperty(holder, "me", {
		get: getMe,
		set(value) {
			this._me = value * factor;
		},
		enumerable: true,
		configurable: true
	});
	return holder;
}
