/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/layouts/dup-map-obj/ns/one.mjs
 *	@Date: 2026-12-12T17:02:58-08:00 (1797123778)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T17:51:31-08:00 (1797126691)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The first of two files exporting one name: a Map.
 * @module api_test_lifted_objects/layouts/dup-map-obj/ns/one
 */

export const dup = new Map([["k", "v"]]);

// The file's own export, kept where a test reads it: the build must never write into it.
(globalThis.lifted_own ??= {})["dup-map-obj"] = dup;
