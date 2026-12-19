/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_typegen_runtime_assigned/conf.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T06:09:44-08:00 (1796566184)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The #975 fixture: members a module assigns onto its exported objects at runtime.
 */

/**
 * The settings.
 */
export const settings = { a: 1 };
settings.b = 2; // runtime assignment
settings.extra = { deep: 3 };
settings.list = [1, "x"];
settings.handle = () => "on";

export const plain = { a: 1 };
// plain.b = 2 — only a comment
export const note = "plain.b = 2 — only a string";

export const mixed = { start: 0 };
mixed.flag = true;
mixed.nothing = undefined;
mixed.absent = null;
mixed.big = 10n;
mixed.mark = Symbol("skip");
mixed.matrix = [1, [2, 3]];
mixed.bare = Object.create(null);
mixed.bare.x = 1;
mixed.selfish = {};
mixed.selfish.selfish = mixed.selfish;
