/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/twin-import.mjs
 *	@Date: 2026-12-29T13:44:01-08:00 (1798580641)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T14:06:03-08:00 (1798581963)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A per-root twin importer whose query counter stays private to the suite.
 * @module tests/vitests/setup/twin-import
 */

import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Build a suite's twin importer for one fixture root, each import getting a fresh query stamp.
 * @param {string} fixture - The suite's fixture root.
 * @returns {(file: string) => Promise<object>} The importer.
 */
export function makeTwinImporter(fixture) {
	let twins = 0;
	return (file) => import(`${pathToFileURL(join(fixture, file)).href}?plain-twin-${++twins}`);
}
