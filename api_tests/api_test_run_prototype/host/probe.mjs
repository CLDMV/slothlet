/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_prototype/host/probe.mjs
 *	@Date: 2026-11-30T09:31:13-08:00 (1796059873)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T09:42:51-08:00 (1796060571)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Reads the victim's class prototype inside runs, from module code through `self`.
 * @module api_test_run_prototype.probe
 */
import { self } from "@cldmv/slothlet/runtime";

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

/**
 * How the array on the class's prototype reads in a run with no tree of its own.
 * @returns {Promise<object>} What the run reads.
 */
export function arrayReads() {
	return self.slothlet.context.run({}, () => {
		const kinds = self.victim.v.Account.prototype.kinds;
		return {
			isArray: Array.isArray(kinds),
			length: kinds.length,
			items: [...kinds],
			json: JSON.stringify(kinds),
			keys: Object.keys(kinds)
		};
	});
}
