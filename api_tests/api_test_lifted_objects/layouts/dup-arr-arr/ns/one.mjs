/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/layouts/dup-arr-arr/ns/one.mjs
 *	@Date: 2026-12-12T03:07:17-08:00 (1797073637)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-17T23:58:48-08:00 (1797580728)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file of the `dup-arr-arr/ns/one.mjs` layout.
 * @module api_test_lifted_objects/layouts/dup-arr-arr/ns/one.mjs
 */

export const dup = [1, 2];

// The file's own export, kept where a test reads it: the build must never write into it.
(globalThis.lifted_own ??= {})["dup-arr-arr"] = dup;
