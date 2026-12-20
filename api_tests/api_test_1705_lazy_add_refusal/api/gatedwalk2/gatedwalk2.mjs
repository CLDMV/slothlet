/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/api/gatedwalk2/gatedwalk2.mjs
 *	@Date: 2026-12-20T01:32:43-08:00 (1797759163)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T03:31:28-08:00 (1797766288)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The second gated base module, for the two-adds row (#1724): its top level awaits its own test gate, so
 * a second add whose mount path reaches it pauses inside its own walk — its walk window open, above the
 * first add's — while the first add's walk resumes and makes the denied call its own. A base module
 * `plain` container holds a member, so the add the row mounts under it walks a plain container and makes
 * no refused call of its own.
 * @module api_test_1705_lazy_add_refusal/gatedwalk2
 */

// The test's signal that this module's top level has begun and is paused here: the test waits for it
// instead of counting engine turns to know the add is suspended inside its own walk (#1724 r3).
globalThis.__lazyAddRefusalGateStarted2?.();

await globalThis.__lazyAddRefusalGate2;

export default {
	plain: {
		held: 1
	}
};
