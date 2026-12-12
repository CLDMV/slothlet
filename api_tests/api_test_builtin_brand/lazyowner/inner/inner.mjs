/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand/lazyowner/inner/inner.mjs
 *	@Date: 2026-11-30T21:16:09-08:00 (1796102169)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:26:55-08:00 (1796142415)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file whose loading is counted: classifiers must answer an unloaded lazy node without loading it. It
 * lives one folder below the `lazyowner` mount, so mounting the module loads none of it.
 * @module api_tests/api_test_builtin_brand/lazyowner/inner/inner
 */

import { MAKE } from "../../lib/brand-rows.mjs";

const LOADS = Symbol.for("cldmv.test.builtinBrand.loads");
globalThis[LOADS] = (globalThis[LOADS] ?? 0) + 1;

export const u8 = MAKE.u8();
export const dv = MAKE.dv();
export const ab = MAKE.ab();
export const err = MAKE.err();
export const date = MAKE.date();
