/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shared_tla_order/lib/shared.mjs
 *	@Date: 2026-12-11T22:20:00-08:00 (1797056400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:40:32-08:00 (1798825232)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module with a top-level `await` that `first.mjs` starts loading and the importing file imports. In
 * the early order it waits until the importing file is reached; in the late one it finishes on its own.
 * @module api_test_shared_tla_order.lib.shared
 */
import { early, gate, order } from "./order.mjs";

await (early ? gate : null);
order.push("shared finished");
