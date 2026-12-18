/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/layouts/overlap/ns/one.mjs
 *	@Date: 2026-12-12T03:07:17-08:00 (1797073637)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-17T23:58:57-08:00 (1797580737)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The shapes as named exports of a file with no default, from a helper file the calling module imports too.
 * @module api_test_lifted_objects/layouts/overlap/ns/one
 */

import { SHAPES } from "../../../lib/overlap-lifted.mjs";

export const plain = SHAPES.plain();
export const inst = SHAPES.inst();
export const getterObj = SHAPES.getterObj();
export const instPrivate = SHAPES.instPrivate();
export const ownProxy = SHAPES.ownProxy();
