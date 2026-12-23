/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2093_proxy_member_reads/api/store.mjs
 *	@Date: 2026-12-22T21:42:56-08:00 (1798004576)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T22:55:47-08:00 (1798008947)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A plain object the rows close and read through a view the module keeps, so a row pins what a captured
 * view of a plain frozen export answers (#2093).
 * @module api_test_2093_proxy_member_reads/api/store
 */

/** The plain object: a data member and an object member, nothing else. */
export default { a: 1, box: { s: "SECRET" } };
