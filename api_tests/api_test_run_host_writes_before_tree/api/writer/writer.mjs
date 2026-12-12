/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_writes_before_tree/api/writer/writer.mjs
 *	@Date: 2026-11-30T21:33:42-08:00 (1796103222)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T11:07:34-08:00 (1796152054)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that reads and writes the `data` module through its own `self`.
 */
import { self } from "@cldmv/slothlet/runtime";
import { READ } from "../../lib/closings.mjs";

/**
 * Load the `data` module.
 * @returns {Promise<boolean>} What it answers.
 */
export async function warm() {
	return self.data.ready();
}

/**
 * Read `data.cfg.n` through `self`.
 * @returns {Promise<number>} The value.
 */
export async function n() {
	await self.data.ready();
	return self.data.cfg.n;
}

/**
 * Set `data.cfg.n` through `self`.
 * @param {number} value - The value.
 * @returns {Promise<number>} What `self` reads back.
 */
export async function setN(value) {
	await self.data.ready();
	self.data.cfg.n = value;
	return self.data.cfg.n;
}

/** What {@link change} does through `self`, by name. */
const CHANGES = {
	proto: () => Object.setPrototypeOf(self.data.cfg, { inherited: 1 }),
	preventExtensions: () => Object.preventExtensions(self.data.cfg.nested),
	seal: () => Object.seal(self.data.cfg.nested),
	freeze: () => Object.freeze(self.data.cfg.nested),
	preventExtensionsWrite: () => Object.preventExtensions(self.data.cfg.nested),
	sealWrite: () => Object.seal(self.data.cfg.nested),
	freezeWrite: () => Object.freeze(self.data.cfg.nested),
	mapSet: () => self.data.map.set("k", 3),
	mapLabel: () => (self.data.map.label = "m"),
	setAdd: () => self.data.set.add(3),
	date: () => self.data.date.setTime(5),
	bytes: () => (self.data.bytes[0] = 9)
};

/**
 * Make one change to `data` through `self`.
 * @param {string} name - The change.
 * @returns {Promise<void>}
 */
export async function change(name) {
	await self.data.ready();
	CHANGES[name]();
}

/**
 * Whether a change throws the TypeError a change to a closed object throws in strict code (as this file is).
 * @param {function(): *} make - The change.
 * @returns {boolean} True when it threw that.
 */
function refused(make) {
	try {
		make();
		return false;
	} catch (error) {
		if (error instanceof TypeError) return true;
		throw error;
	}
}

/** What {@link look} reads through `self`, by name. */
const LOOKS = {
	proto: () => self.data.cfg.inherited,
	preventExtensions: () => Object.isExtensible(self.data.cfg.nested),
	seal: () => Object.isSealed(self.data.cfg.nested),
	freeze: () => Object.isFrozen(self.data.cfg.nested),
	preventExtensionsWrite: () => [refused(() => (self.data.cfg.nested.added = 1)), "added" in self.data.cfg.nested],
	sealWrite: () => [refused(() => delete self.data.cfg.nested.a), "a" in self.data.cfg.nested],
	freezeWrite: () => [refused(() => (self.data.cfg.nested.a = 9)), self.data.cfg.nested.a],
	mapSet: () => self.data.map.get("k"),
	mapLabel: () => self.data.map.label,
	setAdd: () => self.data.set.has(3),
	date: () => self.data.date.getTime(),
	bytes: () => self.data.bytes[0]
};

/**
 * Read what one change made, through `self`.
 * @param {string} name - The change.
 * @returns {Promise<*>} The read.
 */
export async function look(name) {
	await self.data.ready();
	return LOOKS[name]();
}

/**
 * Read what a closing of `data.cfg.nested` made, through `self` (see `lib/closings.mjs`).
 * @param {string} name - The closing.
 * @returns {Promise<*>} The read.
 */
export async function read(name) {
	await self.data.ready();
	return READ[name](self);
}
