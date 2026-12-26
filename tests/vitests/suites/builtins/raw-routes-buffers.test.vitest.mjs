/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/raw-routes-buffers.test.vitest.mjs
 *	@Date: 2026-11-30T21:20:03-08:00 (1796102403)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T01:43:06-08:00 (1796118186)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function the host put on a built-in prototype never receives another module's raw object from a
 * brand call through a reader's route (buffers,typedarray,dataview,atomics).
 *
 * @description
 * Per row (generated from the prototype, as in the family suites) and per reader route (`self`, a handed value, a
 * run), the host replaces every own member of the row's prototype with a function that records its receiver and
 * arguments and calls what it replaced, then the reader makes the brand call. No recorded value and no callback
 * argument is one of the owner's raw objects (told by identity: the owner notes each one, so a copy of one is not one; a Proxy is never one), reads
 * answer as the plain twin, and a refused write leaves the owner's value unchanged. Permissions on, precise and fast,
 * eager/lazy × async/live. See `tests/vitests/setup/builtin-brand-harness.mjs`.
 *
 * Not covered here: the same rows with a second copy of slothlet loaded while the first is installed (see the
 * two-copies suite).
 * @module tests/vitests/suites/builtins/raw-routes-buffers
 */

import { rawRoutesSuite, rowsModule } from "../../setup/builtin-brand-harness.mjs";

rawRoutesSuite(["buffers", "typedarray", "dataview", "atomics"], await rowsModule());
