/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/runtime/self-kept-prototype-outside-call.test.vitest.mjs
 *	@Date: 2026-12-13T20:28:23-08:00 (1797222503)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T20:47:52-08:00 (1797223672)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A kept `self` used where no call runs refuses a prototype change and a closing of itself with
 * `CONTEXT_NOT_ACTIVE_SELF`.
 *
 * `Object.setPrototypeOf(self, …)` and `Object.preventExtensions(self)` outside any call used to answer `false`
 * silently, while the changes beside them (`defineProperty`, `delete`) threw `CONTEXT_NOT_ACTIVE_SELF` there: no
 * instance is known where no call runs, so the rule for `self` as a whole cannot be applied, and the change is
 * refused the way those are. The two now answer as those do, and the context check comes first: the answer is
 * `CONTEXT_NOT_ACTIVE_SELF`, never `API_STRUCTURE_CLOSE_REFUSED`, since no instance's option can apply where no
 * instance is known. Inside a call they stay refused (the trap answers `false`, so the call throws the engine's
 * `TypeError`), as `self` keeps its prototype and stays extensible for every module.
 *
 * Fixture: `api_tests/api_test_self_write_reach`'s `api/`.
 * @module tests/vitests/suites/runtime/self-kept-prototype-outside-call
 */
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { self } from "@cldmv/slothlet/runtime";
import { TEST_DIRS, apiPart } from "../../setup/vitest-helper.mjs";

const FIXTURE = apiPart(TEST_DIRS.API_TEST_SELF_WRITE_REACH);

describe("a kept self's prototype outside any call", () => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	it("setPrototypeOf is refused with CONTEXT_NOT_ACTIVE_SELF, and self keeps its prototype", async () => {
		api = await slothlet({ base: FIXTURE, mode: "eager", runtime: "async", silent: true });
		const proto = Object.getPrototypeOf(self);
		let refused = null;
		try {
			Object.setPrototypeOf(self, {});
		} catch (error) {
			refused = error?.code ?? error?.name;
		}
		expect(refused).toBe("CONTEXT_NOT_ACTIVE_SELF");
		expect(Object.getPrototypeOf(self)).toBe(proto);
		expect(typeof api.slothlet.version).toBe("string");
	});

	it("preventExtensions is refused with CONTEXT_NOT_ACTIVE_SELF, and self stays extensible", async () => {
		api = await slothlet({ base: FIXTURE, mode: "eager", runtime: "async", silent: true });
		let refused = null;
		try {
			Object.preventExtensions(self);
		} catch (error) {
			refused = error?.code ?? error?.name;
		}
		// The context check comes first: no instance is known outside any call, so no instance's option applies,
		// and the answer is CONTEXT_NOT_ACTIVE_SELF, never API_STRUCTURE_CLOSE_REFUSED.
		expect(refused).toBe("CONTEXT_NOT_ACTIVE_SELF");
		expect(Object.isExtensible(self)).toBe(true);
		expect(typeof api.slothlet.version).toBe("string");
	});

	it("inside a call a prototype change is still refused, and the prototype is unchanged", async () => {
		api = await slothlet({ base: FIXTURE, mode: "eager", runtime: "async", silent: true });
		const proto = Object.getPrototypeOf(self);
		await api.slothlet.context.run({}, () => {
			expect(() => Object.setPrototypeOf(self, {})).toThrow(TypeError);
		});
		expect(Object.getPrototypeOf(self)).toBe(proto);
	});
});
