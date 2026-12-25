/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created_cross/a/peer.mjs
 *	@Date: 2026-12-19T13:39:12-08:00 (1797716352)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T00:40:30-08:00 (1798216830)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The first module's code that replaces and deletes a member another module created on its node.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {string} `"done"` or the step's result, or the error code it was refused with.
 * @example
 * attempt(() => {}); // "done"
 */
function attempt(step) {
	try {
		const result = step();
		return typeof result === "string" ? result : "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Create the member `made` on the first module's node anew, after it was removed: delete what is there, then set.
 * @returns {string} Its outcome.
 * @example
 * recreateMade(); // "done"
 */
export function recreateMade() {
	return attempt(() => {
		delete self.p.store.made;
		self.p.store.made = "peer2";
	});
}

/**
 * Read the member `made` on the first module's node: this module's read of it.
 * @returns {string} What the member answers, or the error code the read was refused with.
 * @example
 * readMade(); // "made"
 */
export function readMade() {
	return attempt(() => String(self.p.store.made));
}

/**
 * Replace the member `made` on the first module's node.
 * @returns {string} Its outcome.
 * @example
 * replaceMade();
 */
export function replaceMade() {
	return attempt(() => {
		self.p.store.made = "peer";
	});
}

/**
 * Delete the member `made` on the first module's node.
 * @returns {string} Its outcome.
 * @example
 * deleteMade();
 */
export function deleteMade() {
	return attempt(() => {
		if (!delete self.p.store.made) throw new Error("NOT_DELETED");
	});
}

/**
 * Remove the last element of the node's array.
 * @returns {string} What was removed, or the error code the removal was refused with.
 * @example
 * popList(); // "2"
 */
export function popList() {
	return attempt(() => String(self.p.store.list.pop()));
}

/**
 * Set an element of the node's array.
 * @param {number} index - The element.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * setListAt(1); // "done"
 */
export function setListAt(index) {
	return attempt(() => {
		self.p.store.list[index] = "peer";
	});
}

/**
 * Set the key `extra` of the node's data object.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * setExtra(); // "done"
 */
export function setExtra() {
	return attempt(() => {
		self.p.store.data.extra = "peer";
	});
}

/**
 * Delete the key `extra` of the node's data object.
 * @returns {string} `"done"`, or the error code the deletion was refused with.
 * @example
 * deleteExtra(); // "done"
 */
export function deleteExtra() {
	return attempt(() => {
		if (!delete self.p.store.data.extra) throw new Error("NOT_DELETED");
	});
}

/**
 * Replace the member the other module created on its own node.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * replaceOwnMade(); // "LOOSE_SET_NOT_OWNED"
 */
export function replaceOwnMade() {
	return attempt(() => {
		self.q.maker.made = "peer";
	});
}

/**
 * Replace the symbol-keyed member the other module created on this module's node.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * replaceSymbolic();
 */
export function replaceSymbolic() {
	return attempt(() => {
		self.p.store[Symbol.for("write-created-cross.made")] = "peer";
	});
}

/**
 * Delete the symbol-keyed member the other module created on this module's node.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * deleteSymbolic();
 */
export function deleteSymbolic() {
	return attempt(() => {
		if (!delete self.p.store[Symbol.for("write-created-cross.made")]) throw new Error("NOT_DELETED");
	});
}

/**
 * Create a member of this module's own on its node, beside what the other module creates there.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * createOwnMade(); // "done"
 */
export function createOwnMade() {
	return attempt(() => {
		self.p.store.made2 = "peer";
	});
}

/**
 * Add the key `k` to the member the other module created on this module's node.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * addMadeKey(); // "LOOSE_SET_NOT_OWNED"
 */
export function addMadeKey() {
	return attempt(() => {
		self.p.store.made.k = 7;
	});
}

/**
 * Set the key `v` the other module's created member holds, on this module's node.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * setMadeV(); // "LOOSE_SET_NOT_OWNED"
 */
export function setMadeV() {
	return attempt(() => {
		self.p.store.made.v = 7;
	});
}

/**
 * Write an object over the member the other module created on this module's node.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * replaceMadeWithNode(); // "done"
 */
export function replaceMadeWithNode() {
	return attempt(() => {
		self.p.store.made = { v: 1, by: "peer" };
	});
}
