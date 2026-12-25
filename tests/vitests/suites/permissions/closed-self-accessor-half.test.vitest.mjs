/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/closed-self-accessor-half.test.vitest.mjs
 *	@Date: 2026-12-24T12:44:42-08:00 (1798145082)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T16:56:24-08:00 (1798160184)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A closed self's own target follows the root's closings (#1921): after a freeze its copy of an accessor
 * member holds the stand-in halves, not the host's own, so the caller decides at the call; and a member deleted from a
 * `preventExtensions`-closed root drops from the closed self's keys and descriptions as it drops from the api.
 * @description
 * The host freezes an api whose root holds an accessor member, and a module reads the member through its closed `self`:
 * what the description holds is a stand-in the copy stood in (never the host's own half — compared by source, which a
 * mirror regression copying the raw halves would fail), and calling it is decided by the caller — a denied module is
 * refused, an allowed one reads. The host closes the root with `Object.preventExtensions` alone and a module deletes a
 * member of its own: the delete answers true and the member is gone from the closed self's keys and descriptions as it
 * is from the api. And the closed self lists, describes and closes as the closed api does — for an arrow root, whose
 * copy (a bound function) holds no `prototype` of its own, and whose `length` and `name` answer as the root's do.
 * @description
 * The host freezes an api whose root holds an accessor member, and a module reads the member through its closed `self`:
 * what the description holds is a stand-in the copy stood in (never the host's own half — compared by source, which a
 * mirror regression copying the raw halves would fail), and calling it is decided by the caller — a denied module is
 * refused, an allowed one reads. The host closes the root with `Object.preventExtensions` alone and a module deletes a
 * member of its own: the delete answers true and the member is gone from the closed self's keys and descriptions as it
 * is from the api. A closed arrow root, with a symbol-keyed accessor the host defined before the close, is then listed,
 * described and compared member by member against the closed api.
 *
 * Fixture: `api_tests/api_test_closed_self_accessor/api` (`root.mjs` + `probe.mjs`) for the closings; the arrow root of
 * `api_tests/api_test_closed_self_parity/api` for the parity row.
 *
 * @module tests/vitests/suites/permissions/closed-self-accessor-half
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(FIXTURE, "../../../..", "api_tests", "api_test_closed_self_accessor", "api");
const ARROW = path.join(FIXTURE, "../../../..", "api_tests", "api_test_closed_self_parity", "api");

describe("a closed self's own target follows the root's closings", () => {
	it("after a freeze the copy holds the stand-in half, and the caller decides", async () => {
		const api = await slothlet({
			base: ROOT,
			mode: "eager",
			runtime: "async",
			silent: true,
			permissions: { mode: "on" }
		});
		try {
			await api.probe.ready();
			const hostGet = () => 1;
			Object.defineProperty(api, "acc", { get: hostGet, enumerable: true, configurable: true });
			Object.freeze(api);
			// The module reads through its closed self: the value answers, and the half the description holds is not
			// the host's own function — the copy stood it in, so a call decides by the caller.
			expect(await api.probe.accRead()).toEqual({ value: 1 });
			const half = await api.probe.accHalf();
			expect(half).not.toBeNull();
			expect(half).not.toBe(String(hostGet));
		} finally {
			await api.slothlet.shutdown();
		}
		// A module a rule denies is refused the read: the stand-in decides, and the half it holds is still not the
		// host's own.
		const denied = await slothlet({
			base: ROOT,
			mode: "eager",
			runtime: "async",
			silent: true,
			permissions: { mode: "on", rules: [{ caller: "probe.**", target: "**", effect: "deny" }] }
		});
		try {
			await denied.probe.ready();
			const hostGet = () => 1;
			Object.defineProperty(denied, "acc", { get: hostGet, enumerable: true, configurable: true });
			Object.freeze(denied);
			expect(await denied.probe.accRead()).toEqual({ threw: "PERMISSION_DENIED" });
			const half = await denied.probe.accHalf();
			expect(half).not.toBeNull();
			expect(half).not.toBe(String(hostGet));
		} finally {
			await denied.slothlet.shutdown();
		}
	});

	it("a member deleted from a preventExtensions-closed root drops from the closed self as from the api", async () => {
		const api = await slothlet({ base: ROOT, mode: "eager", runtime: "async", silent: true });
		try {
			await api.probe.ready();
			expect(await api.probe.make()).toBe(1);
			Object.preventExtensions(api);
			const out = await api.probe.drop("mark");
			expect(out.done).toBe(true);
			expect(out.has).toBe(false);
			expect(out.keys).not.toContain("mark");
			// The api agrees: the member is gone from it, and nothing describes it.
			expect("mark" in api).toBe(false);
			expect(Object.getOwnPropertyDescriptor(api, "mark")).toBeUndefined();
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a closed self lists, describes and closes as the closed api does", async () => {
		const api = await slothlet({ base: ARROW, mode: "eager", runtime: "async", silent: true });
		try {
			await api.probe.ready();
			const hostGet = () => 1;
			const acc = Symbol("acc");
			Object.defineProperty(api, acc, { get: hostGet, enumerable: true, configurable: true });
			Object.freeze(api);
			const fromSelf = await api.probe.state();
			// The host answers the same rows over the api: keys, each member's descriptor flags (values left out — an
			// accessor's halves are the stand-ins both sides hold), the three closings, and a function root's
			// `length` and `name`.
			const flags = (descriptor) =>
				descriptor === undefined
					? undefined
					: {
							configurable: descriptor.configurable,
							enumerable: descriptor.enumerable,
							writable: descriptor.writable,
							data: "value" in descriptor
						};
			const described = {};
			for (const key of Reflect.ownKeys(api)) described[String(key)] = flags(Object.getOwnPropertyDescriptor(api, key));
			expect(fromSelf).toEqual({
				keys: Reflect.ownKeys(api).map(String).sort(),
				described,
				closings: [Object.isExtensible(api), Object.isSealed(api), Object.isFrozen(api)],
				length: Object.getOwnPropertyDescriptor(api, "length")?.value,
				name: Object.getOwnPropertyDescriptor(api, "name")?.value
			});
		} finally {
			await api.slothlet.shutdown();
		}
	});
});
