/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2370_frame_names/p/p.mjs
 *	@Date: 2026-12-27T09:54:42-08:00 (1798394082)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:16-08:00 (1798824856)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function default with a named export: the folder's function is composed behind a layer that
 * carries the export. Each waits on a gate the host holds before it reads `self.data.get`.
 * @module api_tests/api_test_2370_frame_names/p/p
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Waits on gate `a`, then calls the data leaf.
 * @returns {Promise<string>} The leaf's answer, or rejects with the refusal.
 */
export default async function impl() {
	await globalThis.slothletFrameGates.a.wait();
	return self.data.get();
}

/**
 * Waits on gate `b`, then calls the data leaf.
 * @returns {Promise<string>} The leaf's answer, or rejects with the refusal.
 */
export async function other() {
	await globalThis.slothletFrameGates.b.wait();
	return self.data.get();
}
