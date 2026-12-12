/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_events_module_mounter/api/mounter.mjs
 *	@Date: 2026-11-29T22:55:20-08:00 (1796021720)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T22:57:55-08:00 (1796021875)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that mounts a manifest module through `self.slothlet.api.modules.add`.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Mount the manifest module found under a folder.
 * @param {string} name - The module's package name.
 * @param {string} root - The folder to discover it in.
 * @returns {Promise<string>} `"done"`, or the code the mount was refused with.
 * @example
 * await mount("@local/evt-plugin", "/abs/api_tests/api_test_events_module"); // "done"
 */
export async function mount(name, root) {
	try {
		await self.slothlet.api.modules.add(name, { discover: { root } });
		return "done";
	} catch (error) {
		return error?.code ?? String(error);
	}
}
