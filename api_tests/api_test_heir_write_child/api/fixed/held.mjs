/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_write_child/api/fixed/held.mjs
 *	@Date: 2026-12-12T20:16:05-08:00 (1797135365)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T20:16:05-08:00 (1797135365)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The node whose member is read-only in what it stands for: an heir's write at it is refused, as on the plain twin.
 * @module api_test_heir_write_child.api.fixed.held
 */
const held = { open: 1 };
Object.defineProperty(held, "locked", { value: 2, writable: false, enumerable: true, configurable: true });
export default held;
