/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/function-key-order.browser.test.vitest.mjs
 *	@Date: 2026-12-08T12:35:09-08:00 (1796762109)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T14:53:24+00:00 (1797260004)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function node lists the keys of its kind in the order the value it stands for lists them, on the
 * engine that runs.
 *
 * @description
 * The rows are in `cases/function-key-order.mjs`; the instance is composed in browser mode from a manifest of
 * `api_test_browser_fn_members`.
 */

import { describe, it, expect } from "vitest";
import { env } from "./helpers/browser-env.mjs";
import { defineRows } from "./helpers/rows.mjs";
import { rows } from "./cases/function-key-order.mjs";

defineRows({ describe, it, expect }, "browser: a function node's key order", rows, env);
