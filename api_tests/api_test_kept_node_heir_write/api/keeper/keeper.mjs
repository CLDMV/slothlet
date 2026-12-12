/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_kept_node_heir_write/api/keeper/keeper.mjs
 *	@Date: 2026-12-12T01:30:00-08:00 (1797067800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T01:30:00-08:00 (1797067800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that keeps a node of the tree, and writes through an object inheriting from it.
 * @module api_test_kept_node_heir_write/keeper
 */

import { self } from "@cldmv/slothlet/runtime";

const SYM = Symbol.for("slothlet.test.kept.sym");
let kept;

/** Keep `f.sub`. */
export function keep() {
	kept = self.f.sub;
}

/**
 * Whether the file of `f.sub` has loaded.
 * @returns {boolean} True once it has.
 */
export function loaded() {
	return globalThis.__keptNodeLoaded === true;
}

/**
 * Write through an object inheriting from the kept node.
 * @param {string} key - The member written: `n` is a data member, `sn` is the setter.
 * @param {*} value - The value.
 * @returns {{own: Array<string>}} The heir's own keys of interest after the write.
 */
export function heirWrite(key, value) {
	const heir = Object.create(kept);
	heir[key === "sym" ? SYM : key] = value;
	return { own: ["n", "sn", "sv"].filter((name) => Object.hasOwn(heir, name)) };
}

/**
 * Keep `f.sub`, then write through an heir of it in the same tick, reporting whether the file had loaded just before.
 * @param {string} key - The member written.
 * @param {*} value - The value.
 * @returns {{loadedBefore: boolean, own: Array<string>}} The load state before the write and the heir's own keys after it.
 */
export function keepAndHeirWrite(key, value) {
	kept = self.f.sub;
	const loadedBefore = globalThis.__keptNodeLoaded === true;
	return { loadedBefore, ...heirWrite(key, value) };
}

/**
 * Write through an heir of the kept node, reporting whether the file had loaded just before the write.
 * @param {string} key - The member written.
 * @param {*} value - The value.
 * @returns {{loadedBefore: boolean, own: Array<string>}} The load state before the write and the heir's own keys after it.
 */
export function heirWriteChecked(key, value) {
	const loadedBefore = globalThis.__keptNodeLoaded === true;
	return { loadedBefore, ...heirWrite(key, value) };
}

/**
 * What `self` answers under a key of `f.sub` now.
 * @param {string} key - The member.
 * @returns {*} The value.
 */
export function viaSelf(key) {
	return self.f.sub[key];
}

/**
 * What the kept node holds under a key.
 * @param {string} key - The member.
 * @returns {*} The value.
 */
export function held(key) {
	return kept[key];
}
