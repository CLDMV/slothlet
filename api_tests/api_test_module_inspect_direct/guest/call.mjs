/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_inspect_direct/guest/call.mjs
 *	@Date: 2026-12-18T10:00:00-08:00 (1797616800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T10:00:00-08:00 (1797616800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that calls a value's inspect hook by hand and reports what came back.
 * @module api_test_module_inspect_direct.guest.call
 */

import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

/**
 * Call the hook of the node at `path` as a module does and name the raw value it handed back, if any.
 * @param {string} path - Dotted path below `self.v`.
 * @param {number} depth - The depth the hook is asked at.
 * @returns {Promise<{raw: ?string}>} The name of the raw value returned, or null when none was.
 */
export const direct = async (path, depth) => {
	let node = self.v;
	for (const key of path.split(".")) node = await node[key];
	const result = node[util.inspect.custom](depth, {}, util.inspect);
	const raw = globalThis.__inspectDirect.raw;
	return { raw: Object.keys(raw).find((key) => raw[key] === result) ?? null };
};

/**
 * Print the node at `path` with `util.inspect`, as a module does.
 * @param {string} path - Dotted path below `self.v`.
 * @returns {Promise<string>} What it prints.
 */
export const shown = async (path) => {
	let node = self.v;
	for (const key of path.split(".")) node = await node[key];
	return String(util.inspect(node));
};

/**
 * Call the hook of the node at `path` by hand and print what came back, as a module does.
 * @param {string} path - Dotted path below `self.v`.
 * @param {number} depth - The depth the hook is asked at.
 * @returns {Promise<string>} What the hook answered, printed.
 */
export const directText = async (path, depth) => {
	let node = self.v;
	for (const key of path.split(".")) node = await node[key];
	const result = node[util.inspect.custom](depth, {}, util.inspect);
	return typeof result === "string" ? result : String(util.inspect(result));
};

/**
 * Print the node at `path` inside a full-isolation run this module opens, as the run's reader sees it.
 * @param {string} path - Dotted path below `self.v`.
 * @returns {Promise<string>} What it prints, or `"throws"`.
 */
export const shownInRun = async (path) =>
	self.slothlet.context.run.self({ isolation: "full" }, async () => {
		try {
			return await shown(path);
		} catch {
			return "throws";
		}
	});
