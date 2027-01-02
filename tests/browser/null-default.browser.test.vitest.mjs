/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/null-default.browser.test.vitest.mjs
 *	@Date: 2026-11-15T12:34:03-08:00 (1794774843)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:48-08:00 (1798825368)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file whose default export is `null` or `undefined` reads as that value in the browser, and a module the rules deny it is refused it.
 *
 * @description
 * The rows are in `cases/null-default.mjs`; each instance is composed in browser mode from a manifest of the fixture's files.
 */

import { describe, it, expect } from "vitest";
import { env } from "./helpers/browser-env.mjs";
import { defineRows } from "./helpers/rows.mjs";
import { rows } from "./cases/null-default.mjs";

defineRows({ describe, it, expect }, "browser: a null or undefined default export", rows, env);
