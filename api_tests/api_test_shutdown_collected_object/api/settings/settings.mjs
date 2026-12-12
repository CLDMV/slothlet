/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected_object/api/settings/settings.mjs
 *	@Date: 2026-11-30T23:32:30-08:00 (1796110350)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:40:33-08:00 (1796110833)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file that exports a plain object, so the api holds a node built from the module's own object.
 * @module api_test_shutdown_collected_object.settings
 */

/**
 * Plain settings object, read through the api.
 * @type {{ level: number, nested: { deep: boolean } }}
 */
export const options = { level: 1, nested: { deep: true } };
