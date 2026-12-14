/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_in_host_run_chain/r/act.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose object puts a node back where it already sits, when the host reads it.
 * @module api_test_self_in_host_run_chain/r/act
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Make an object whose getter assigns `self.w` to itself.
 * @returns {{x: number}} The object.
 */
export function make() {
	return {
		get x() {
			const node = self.w;
			self.w = node;
			return 1;
		}
	};
}

// What the module kept of `self.w`, to put back later.
let kept;

/**
 * Keep the node `self.w` is now.
 * @returns {boolean} True once kept.
 */
export function keep() {
	kept = self.w;
	return true;
}

/**
 * Store what was kept at `self.w`.
 * @returns {boolean} True once stored.
 */
export function restore() {
	self.w = kept;
	return true;
}

/**
 * Read the value of `self.w.t`.
 * @returns {Promise<number>} The value.
 */
export async function read() {
	return self.w.t.value;
}

/**
 * Put `self.w` back after a new value was stored at it: a write of what it was before.
 * @returns {Promise<number>} The value read at `self.w.t` after both writes.
 */
export async function swap() {
	const before = self.w;
	self.w = { t: { value: 9 } };
	self.w = before;
	return self.w.t.value;
}

/**
 * Store a new value at `self.w`, then store what is read there once more.
 * @returns {Promise<number>} The value read at `self.w.t` after both writes.
 */
export async function swapSame() {
	self.w = { t: { value: 9 } };
	const now = self.w;
	self.w = now;
	return self.w.t.value;
}

/**
 * Put `self.w` back where it already sits, in strict mode (modules are).
 * @returns {boolean} True when the assignment did not throw.
 */
export function putBack() {
	const node = self.w;
	self.w = node;
	return true;
}

/**
 * Store two new values at `self.w` in turn, then what it was before.
 * @returns {Promise<number>} The value read at `self.w.t` after the writes.
 */
export async function twice() {
	const before = self.w;
	self.w = { t: { value: 7 } };
	self.w = { t: { value: 9 } };
	self.w = before;
	return self.w.t.value;
}

/**
 * Delete `self.w`, then store what it was before.
 * @returns {Promise<number>} The value read at `self.w.t` after both.
 */
export async function delBack() {
	const before = self.w;
	delete self.w;
	self.w = before;
	return self.w.t.value;
}

/**
 * Make an object whose getter does what the leaf of the same name does, when the host reads it.
 * @param {"swap"|"twice"|"delBack"} kind - Which.
 * @returns {{x: *}} The object.
 */
export function handed(kind) {
	const steps = {
		swap: () => {
			const before = self.w;
			self.w = { t: { value: 9 } };
			self.w = before;
		},
		twice: () => {
			const before = self.w;
			self.w = { t: { value: 7 } };
			self.w = { t: { value: 9 } };
			self.w = before;
		},
		delBack: () => {
			const before = self.w;
			delete self.w;
			self.w = before;
		}
	};
	return {
		get x() {
			steps[kind]();
			return self.w.t.value;
		}
	};
}

/**
 * Store a node the host hands in at `self.w`.
 * @param {object} node - The node.
 * @returns {boolean} True once stored.
 */
export function storeGiven(node) {
	self.w = node;
	return true;
}
