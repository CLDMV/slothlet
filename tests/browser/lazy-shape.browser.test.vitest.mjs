/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/lazy-shape.browser.test.vitest.mjs
 *	@Date: 2026-11-15T12:34:03-08:00 (1794774843)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:46-08:00 (1798825366)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a lazy folder's members answer in the browser before and after the folder loads.
 *
 * @description
 * The rows are in `cases/lazy-shape.mjs`; each instance is composed in browser mode from a manifest of the fixture's files.
 */

import { describe, it, expect } from "vitest";
import { env } from "./helpers/browser-env.mjs";
import { defineRows } from "./helpers/rows.mjs";
import { rows } from "./cases/lazy-shape.mjs";

defineRows({ describe, it, expect }, "browser: a lazy folder's members", rows, env);
