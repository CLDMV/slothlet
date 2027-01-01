/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/layouts/dup-obj-obj/ns/one.mjs
 *	@Date: 2026-12-12T03:07:17-08:00 (1797073637)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:37:22-08:00 (1798825042)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file of the `dup-obj-obj/ns/one.mjs` layout.
 * @module api_test_lifted_objects/layouts/dup-obj-obj/ns/one.mjs
 */

export const dup = { a: 1, x: 1 };

// The file's own export, kept where a test reads it: the build must never write into it.
(globalThis.lifted_own ??= {})["dup-obj-obj"] = dup;
