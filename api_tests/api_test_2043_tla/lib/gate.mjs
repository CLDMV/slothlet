/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/lib/gate.mjs
 *	@Date: 2026-12-22T08:18:14-08:00 (1797956294)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:59-08:00 (1798824839)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What `shared.mjs` waits on at its top level: a promise `arrived.mjs` settles once `beta.mjs` is being
 * evaluated. No timer is involved, so the order the files are evaluated in is the same however slow the machine is.
 * @module api_test_2043_tla.lib.gate
 */
export let open;

export const gate = new Promise((resolve) => (open = resolve));
