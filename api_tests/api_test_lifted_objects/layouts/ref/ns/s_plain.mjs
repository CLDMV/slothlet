/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/layouts/ref/ns/s_plain.mjs
 *	@Date: 2026-12-12T03:07:17-08:00 (1797073637)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-17T23:59:00-08:00 (1797580740)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The `plain` value as the default export of a file of its own: the reference for the lifted one.
 * @module api_test_lifted_objects/layouts/ref/ns/s_plain
 */

import { SHAPES } from "../../../lib/shapes-ref.mjs";

const own = SHAPES.plain();

// The file's own export, kept where a test reads it: the build must never write into it.
(globalThis.lifted_own ??= {}).s_plain = own;

export default own;
