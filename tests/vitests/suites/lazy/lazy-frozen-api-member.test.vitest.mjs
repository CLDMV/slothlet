/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-frozen-api-member.test.vitest.mjs
 *	@Date: 2026-12-09T03:56:49-08:00 (1796817409)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T04:05:24-08:00 (1796817924)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member of a frozen api loads and answers as it does in eager mode (#1251).
 *
 * @description
 * Freezing the api before a member has loaded fixes the member's placeholder on the root. When the
 * member's load settles, the settled node cannot be written over the placeholder — the property is
 * non-configurable and non-writable — and the first use threw `TypeError: Cannot redefine property`.
 * The placeholder already forwards to the settled node, so the frozen member answers as eager's.
 * @module tests/vitests/suites/lazy/lazy-frozen-api-member
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_frozen_api_member");

const configs = ["live", "async"].map((runtime) => ({ runtime, name: runtime }));

describe.each(configs)("a member of a frozen api answers as in eager mode (#1251) > $runtime", ({ runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	it("a top-level member and a nested one load and answer after the freeze", async () => {
		const eager = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
		Object.freeze(eager);
		const expectedTop = await eager.vault.get();
		const expectedNested = await eager.ns.inner.value;
		expect(Object.isFrozen(eager)).toBe(true);
		await eager.shutdown();

		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		Object.freeze(api);
		expect(Object.isFrozen(api)).toBe(true);
		expect(await api.vault.get()).toBe(expectedTop);
		expect(await api.ns.inner.value).toBe(expectedNested);
	});
});
