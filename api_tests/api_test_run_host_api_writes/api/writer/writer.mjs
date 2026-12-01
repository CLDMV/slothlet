/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_api_writes/api/writer/writer.mjs
 *	@Date: 2026-11-30T21:33:42-08:00 (1796103222)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:17:37-08:00 (1796113057)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that reads and writes the `data` module through its own `self`.
 */
import { self } from "@cldmv/slothlet/runtime";

/** What each write's read reads, through `self`. */
const READS = {
	setMember: () => self.data.cfg.n,
	setNested: () => self.data.cfg.nested.a,
	newObject: () => self.data.cfg.fresh.k.d,
	define: () => self.data.cfg.d,
	deleteNested: () => "a" in self.data.cfg.nested,
	objectMember: () => self.data.obj.x,
	methodSeesWrite: () => self.data.obj.x,
	instanceField: () => self.data.inst.field,
	instanceDelete: () => self.data.inst.size,
	arrayPush: () => self.data.cfg.list.length,
	functionMember: () => self.data.fn.extra
};

/**
 * Load the `data` module.
 * @returns {Promise<number>} What its function answers.
 */
export async function warm() {
	return self.data.fn(1, 2);
}

/**
 * Read one write's member through `self`, after the `data` module has loaded.
 * @param {string} name - The write.
 * @returns {Promise<*>} What it reads.
 */
export async function read(name) {
	await self.data.fn(1, 2);
	return READS[name]();
}

/**
 * Change `data` through `self`, and read the changes back.
 * @returns {Promise<Array<*>>} What `self` reads after.
 */
export async function poke() {
	await self.data.fn(1, 2);
	self.data.cfg.n = 5;
	self.data.cfg.nested.a = 6;
	delete self.data.cfg.list;
	self.data.fn.extra = "run";
	return state();
}

/**
 * What `self` reads of the members {@link poke} changes.
 * @returns {Array<*>} The members.
 */
export function state() {
	return [self.data.cfg.n, self.data.cfg.nested.a, Array.isArray(self.data.cfg.list), self.data.fn.extra];
}

/**
 * Set `data.cfg.n` through `self`.
 * @param {number} value - The value.
 * @returns {Promise<number>} What `self` reads back.
 */
export async function setN(value) {
	await self.data.fn(1, 2);
	self.data.cfg.n = value;
	return self.data.cfg.n;
}

/**
 * Read `data.cfg.n` and `data.cfg.nested.a` through `self`.
 * @returns {Promise<Array<number>>} The two.
 */
export async function both() {
	await self.data.fn(1, 2);
	return [self.data.cfg.n, self.data.cfg.nested.a];
}
