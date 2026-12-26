/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_revoked_proxy_module/fx/holder.mjs
 *	@Date: 2026-12-21T19:35:00-08:00 (1797910500)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T19:35:00-08:00 (1797910500)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A holder whose member is a Proxy a `revoke` of its own revokes, for the #2001 reload rows.
 *
 * @description
 * The file is mounted at `fx` and reloaded by path: a fresh load builds a live Proxy for `holder.p` again,
 * where the holder the earlier load built holds the revoked one.
 * @module api_tests/api_test_revoked_proxy_module/fx/holder
 */

const { proxy, revoke } = Proxy.revocable({ v: 1 }, {});

export const holder = { p: proxy, revoke };
