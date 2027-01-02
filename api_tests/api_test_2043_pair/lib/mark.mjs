/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_pair/lib/mark.mjs
 *	@Date: 2026-12-22T16:25:19-08:00 (1797985519)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:57-08:00 (1798824837)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Reports to the host that the file importing it is attached to `lib/hold.mjs`. The host's resolve hook
 * gives each importer its own instance, so the report carries that instance's URL.
 * @module api_test_2043_pair.lib.mark
 */
globalThis.__pairMark(import.meta.url);
