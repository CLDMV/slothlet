/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_pair/lib/hold.mjs
 *	@Date: 2026-12-22T12:25:31-08:00 (1797971131)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T16:25:56-08:00 (1797985556)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module with a top-level `await` that only the host releases: the file of a lazy folder imports it
 * and waits, and so does its mounted copy, so both loads are pending together until the host calls
 * `globalThis.__pairGate.release()`. The host sets that gate up before any load starts and releases it once each copy's
 * `lib/mark.mjs` has run, which shows that copy is waiting here.
 * @module api_test_2043_pair.lib.hold
 */
await globalThis.__pairGate.promise;

export const held = true;
