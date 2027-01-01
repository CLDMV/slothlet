/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_permissions/db/write.mjs
 *	@Date: 2026-04-14T17:10:01-07:00 (1776211801)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:42-08:00 (1798825122)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

export const insert = (data) => ({ ok: true, module: "db.write", action: "insert", data });
export const update = (id, data) => ({ ok: true, module: "db.write", action: "update", id, data });
export const remove = (id) => ({ ok: true, module: "db.write", action: "remove", id });
