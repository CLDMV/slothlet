/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_mount/api/mounter.mjs
 *	@Date: 2026-12-12T08:53:05-08:00 (1797094385)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T11:00:24-08:00 (1797102024)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that mounts a folder from inside a call.
 * @module api_test_structure_close_mount.mounter
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Mount a folder at a path of the api.
 * @param {string} path - Where.
 * @param {string} dir - The folder.
 * @returns {Promise<string>} "mounted".
 */
export async function mount(path, dir) {
	await self.slothlet.api.add(path, dir);
	return "mounted";
}

/** A second export, so the file is a namespace. */
export const kind = "mounter";
