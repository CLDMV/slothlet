/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_view_r5/api/data.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A plain object a full-isolation run may store under its own key and write through, with a nested
 * member for the writes that reach a member of the stored node, held where the test reads it raw (#1394 round 5).
 * @module api_test_run_view_r5/api/data
 */

const T = (globalThis.RV5BOX ??= {});

/** The object as the module holds it, so a test can tell a run's copy from the module's own. */
T.box = { n: 0, inner: { n: 0 } };

export const box = T.box;
