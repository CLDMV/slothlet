/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/mods-bad/bad.mjs
 *	@Date: 2026-12-19T22:11:02-08:00 (1797747062)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T22:50:55-08:00 (1797749455)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The folder whose module throws as it is imported: the import failure the failed-add rows mount with.
 * @module api_test_1705_lazy_add_refusal/mods-bad/bad
 */

throw new Error("bad import");
