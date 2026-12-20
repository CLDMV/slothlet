/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1627_merged_proxy_owner/api/owner/store.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T13:48:09-08:00 (1797630489)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A Proxy the module owns. Its members (`mark`, `inner`) are the Proxy's to answer: the ownership walk
 * records the Proxy's own path and nothing under it (#1525), so a write to one of them climbs to this
 * path, and only the module that contributed the Proxy may make it (#1627).
 */
export const conn = new Proxy({ mark: "inside", inner: { x: 1 } }, {});

/**
 * A plain object beside the Proxy, whose members the ownership walk registers as any member's.
 */
export const plain = { mark: "inside", inner: { x: 1 } };
