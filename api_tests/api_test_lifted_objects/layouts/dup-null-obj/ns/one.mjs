/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/layouts/dup-null-obj/ns/one.mjs
 *	@Date: 2026-12-12T17:02:58-08:00 (1797123778)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:37:20-08:00 (1798825040)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The first of two files exporting one name: null.
 * @module api_test_lifted_objects/layouts/dup-null-obj/ns/one
 */

export const dup = null;

// The file's own export, kept where a test reads it: the build must never write into it.
(globalThis.lifted_own ??= {})["dup-null-obj"] = dup;
