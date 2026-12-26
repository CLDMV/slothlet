/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/index.mjs
 *	@Date: 2026-11-30T22:16:03-08:00 (1796105763)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:31:47-08:00 (1796106707)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import map from "./map.mjs";
import set from "./set.mjs";
import weak from "./weak.mjs";
import date from "./date.mjs";
import arrayBuffer from "./array-buffer.mjs";
import sharedArrayBuffer from "./shared-array-buffer.mjs";
import typedArray from "./typed-array.mjs";
import dataView from "./data-view.mjs";
import regexp from "./regexp.mjs";
import primitives from "./primitives.mjs";
import statics from "./statics.mjs";
import constructors from "./constructors.mjs";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * The built-in families the registry wraps, in install order. Plain data; nothing here imports
 * the intrinsics captures, which read this list at load.
 * @type {Array<object>}
 */
export default [map, set, weak, date, arrayBuffer, sharedArrayBuffer, typedArray, dataView, regexp, primitives, statics, constructors];
