/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_suspended_caller/api/ext/views/running.mjs
 *	@Date: 2026-09-28T18:00:00-07:00 (1790643600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:37:57-08:00 (1798825077)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The extension's view — reachable by the extension itself, never by the host's `run.*`.
 * @module api_test_live_suspended_caller.ext.views.running
 */

/**
 * Render a label.
 * @param {string} label - What to render.
 * @returns {string} `"rendered:<label>"`.
 */
export function render(label) {
	return `rendered:${label}`;
}
