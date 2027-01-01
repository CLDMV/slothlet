/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_api_node_default_value/single/dagg.mjs
 *	@Date: 2026-11-14T09:00:00-08:00 (1794675600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:39-08:00 (1798824879)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An `AggregateError`, the file's default export.
 * @module api_test_api_node_default_value/single/dagg
 */

/** An `AggregateError`, the file's default export. */
export default new AggregateError([new Error("first"), new Error("second")], "many");
