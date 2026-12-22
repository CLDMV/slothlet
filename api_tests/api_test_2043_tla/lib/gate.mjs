/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/lib/gate.mjs
 *	@Date: 2026-12-21T22:24:17-08:00 (1797920657)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T22:24:17-08:00 (1797920657)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What `shared.mjs` waits on at its top level: a promise `arrived.mjs` settles once `beta.mjs` is being
 * evaluated. No timer is involved, so the order the files are evaluated in is the same however slow the machine is.
 * @module api_test_2043_tla.lib.gate
 */
let settle;

/**
 * Settled by {@link open}.
 * @type {Promise<void>}
 */
export const gate = new Promise((resolve) => (settle = resolve));

/**
 * Let what waits on the gate go on.
 * @returns {void}
 * @example
 * open();
 */
export const open = () => settle();
