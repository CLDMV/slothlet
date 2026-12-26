/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_modes_processor_direct/api/plug/addapi.mjs
 *	@Date: 2026-11-28T00:00:00-08:00 (1795852800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T00:00:00-08:00 (1795852800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An addapi file with an object default and a named export.
 * @module api_test_modes_processor_direct/plug/addapi.mjs
 */

export default {
	meta: "plug-meta"
};

export function hook() {
	return "plug.hook";
}
