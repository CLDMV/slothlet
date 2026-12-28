/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_two_loads/d/vault.mjs
 *	@Date: 2026-12-27T23:39:33-08:00 (1798443573)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T01:40:16-08:00 (1798450816)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

// A row holds this file's load open with `vaultGate`.
globalThis.vaultLoading?.();
await globalThis.vaultGate;

/** @returns {string|null} The path of the call asking. */
export function whoami() {
	return self.slothlet.metadata.caller()?.path?.join(".") ?? null;
}
