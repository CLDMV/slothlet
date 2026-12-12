/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-frozen-api-member.test.vitest.mjs
 *	@Date: 2026-12-09T03:56:49-08:00 (1796817409)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:07:37-08:00 (1797052057)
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

	const REFUSED = expect.objectContaining({ code: "API_STRUCTURE_CLOSE_REFUSED" });

	// The api root cannot be closed, so a member of it answers as it did before the attempt (#1251's path), in both modes.
	it("a top-level member and a nested one load and answer after a refused freeze", async () => {
		const eager = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
		expect(() => Object.freeze(eager)).toThrow(REFUSED);
		const expectedTop = await eager.vault.get();
		const expectedNested = await eager.ns.inner.value;
		expect(Object.isFrozen(eager)).toBe(false);
		await eager.shutdown();

		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		expect(() => Object.freeze(api)).toThrow(REFUSED);
		expect(Object.isFrozen(api)).toBe(false);
		expect(await api.vault.get()).toBe(expectedTop);
		expect(await api.ns.inner.value).toBe(expectedNested);
	});

	it("the member lists its keys and reads the same twice after a refused freeze, as eager's does", async () => {
		const eager = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
		expect(() => Object.freeze(eager)).toThrow(REFUSED);
		const expectedKeys = Object.keys(eager.vault);
		await eager.shutdown();

		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		expect(() => Object.freeze(api)).toThrow(REFUSED);
		await api.vault.get();
		expect(Object.keys(api.vault)).toEqual(expectedKeys);
		const first = api.vault;
		const second = api.vault;
		expect(first).toBe(second);
	});

	it("a member of an api whose sealing was refused settles and answers as eager's does", async () => {
		const eager = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
		expect(() => Object.seal(eager)).toThrow(REFUSED);
		await eager.vault.get();
		const expectedType = typeof eager.vault;
		await eager.shutdown();

		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		expect(() => Object.seal(api)).toThrow(REFUSED);
		await api.vault.get();
		expect(typeof api.vault).toBe(expectedType);
	});

	it("freezing after the member has loaded is refused and changes nothing", async () => {
		const eager = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
		await eager.vault.get();
		const expected = await eager.vault.get();
		await eager.shutdown();

		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		await api.vault.get();
		expect(() => Object.freeze(api)).toThrow(REFUSED);
		expect(Object.isFrozen(api)).toBe(false);
		expect(await api.vault.get()).toBe(expected);
	});

	it("a member's `typeof` after a refused freeze and its load is the node's, as eager's is", async () => {
		const eager = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
		expect(() => Object.freeze(eager)).toThrow(REFUSED);
		await eager.vault.get();
		const eagerType = typeof eager.vault;
		await eager.shutdown();

		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		expect(() => Object.freeze(api)).toThrow(REFUSED);
		await api.vault.get();
		expect(eagerType).toBe("object");
		expect(typeof api.vault).toBe(eagerType);
	});
});
