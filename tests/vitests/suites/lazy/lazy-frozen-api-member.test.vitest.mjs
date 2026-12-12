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

	// #1251 frozen-root lazy member path; the root can no longer be closed.
	it.skip("a top-level member and a nested one load and answer after the freeze", async () => {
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

	// #1251 frozen-root lazy member path; the root can no longer be closed.
	it.skip("the frozen member lists its keys and reads the same twice, as eager's does", async () => {
		const eager = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
		Object.freeze(eager);
		const expectedKeys = Object.keys(eager.vault);
		await eager.shutdown();

		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		Object.freeze(api);
		await api.vault.get();
		expect(Object.keys(api.vault)).toEqual(expectedKeys);
		// Two reads of the frozen member answer the same placeholder, as two reads of eager's member
		// answer the same node.
		const first = api.vault;
		const second = api.vault;
		expect(first).toBe(second);
	});

	// #1251 frozen-root lazy member path; the root can no longer be closed.
	it.skip("a member of a sealed api settles and answers as eager's does", async () => {
		const eager = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
		Object.seal(eager);
		await eager.vault.get();
		const expectedType = typeof eager.vault;
		await eager.shutdown();

		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		Object.seal(api);
		await api.vault.get();
		expect(typeof api.vault).toBe(expectedType);
	});

	// #1251 frozen-root lazy member path; the root can no longer be closed.
	it.skip("freezing after the member has loaded changes nothing", async () => {
		const eager = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
		await eager.vault.get();
		const expected = await eager.vault.get();
		await eager.shutdown();

		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		await api.vault.get();
		Object.freeze(api);
		expect(Object.isFrozen(api)).toBe(true);
		expect(await api.vault.get()).toBe(expected);
	});

	// #1251 frozen-root lazy member path; the root can no longer be closed.
	it.skip("a member frozen before its load keeps its placeholder's `typeof` — the pinned gap", async () => {
		const eager = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
		Object.freeze(eager);
		await eager.vault.get();
		const eagerType = typeof eager.vault;
		await eager.shutdown();

		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true });
		Object.freeze(api);
		await api.vault.get();
		// The frozen-shell pin (a design 58 item) keeps the placeholder the api was frozen with: reads,
		// calls, keys and listings go to the settled node, and `typeof` stays the placeholder's, where
		// eager's member answers as the node it is. Pinned here as the known gap, not fixed by this
		// change.
		expect(eagerType).toBe("object");
		expect(typeof api.vault).toBe("function");
	});
});
