/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_permissions/untrusted/plugin.mjs
 *	@Date: 2026-04-14T17:10:23-07:00 (1776211823)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:42-08:00 (1798825122)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

export const run = (code) => ({ ok: true, module: "untrusted", action: "run", code });
export const probe = (target) => ({ ok: true, module: "untrusted", action: "probe", target });
