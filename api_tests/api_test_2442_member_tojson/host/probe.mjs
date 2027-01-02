/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2442_member_tojson/host/probe.mjs
 *	@Date: 2026-12-26T10:49:18-08:00 (1798310958)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:27-08:00 (1798824867)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The root module of the #2442 fixture: it holds nothing of its own; the test mounts `owner`, `reader` and `vault`.
 * @module api_test_2442_member_tojson.probe
 */

/**
 * A root export, so the instance has a root member.
 * @returns {string} The root's marker.
 */
export function root() {
	return "probe-2442-root";
}
