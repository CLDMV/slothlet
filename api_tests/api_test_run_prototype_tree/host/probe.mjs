/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_prototype_tree/host/probe.mjs
 *	@Date: 2026-11-30T20:26:57-08:00 (1796099217)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T20:30:22-08:00 (1796099422)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Changes the victim's class prototype inside runs, from module code through `self`.
 * @module api_test_run_prototype_tree.probe
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The prototype writes the runs make, and what they read back in the run.
 * @returns {{kinds: number, frozen: boolean, z: number, early: *}} What the run reads.
 */
function write() {
	const A = self.victim.v.Account;
	A.prototype.kinds.push("x");
	self.victim.v.echo.prototype.z = 1;
	Object.freeze(A.prototype);
	return {
		kinds: A.prototype.kinds.length,
		frozen: Object.isFrozen(A.prototype),
		z: self.victim.v.echo.prototype.z,
		early: A.prototype.early
	};
}

/**
 * A run with no tree of its own.
 * @returns {Promise<object>} What the run read.
 */
export function plainRun() {
	return self.slothlet.context.run({}, () => write());
}

/**
 * A run that mounts a module (so it gets a tree of its own) and then writes, after a prototype write made before the
 * mount.
 * @param {string} extra - The folder to mount.
 * @returns {Promise<object>} What the run read.
 */
export function forkedRun(extra) {
	return self.slothlet.context.run({}, async () => {
		self.victim.v.Account.prototype.early = "before the mount";
		await self.slothlet.api.add("extra", extra);
		return write();
	});
}

/**
 * Whether the array on the class's prototype reads as an array in a run, before and after the run mounts a module.
 * @param {string} extra - The folder to mount.
 * @returns {Promise<{before: boolean, after: boolean}>} The answers.
 */
export function arrayInRun(extra) {
	return self.slothlet.context.run({}, async () => {
		const before = Array.isArray(self.victim.v.Account.prototype.kinds);
		await self.slothlet.api.add("extra", extra);
		return { before, after: Array.isArray(self.victim.v.Account.prototype.kinds) };
	});
}
