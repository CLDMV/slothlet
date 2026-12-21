/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-proto-set.test.vitest.mjs
 *	@Date: 2026-12-20T09:20:00-08:00 (1797787200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T00:01:57-08:00 (1797840117)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A `__proto__` write on the api root is the prototype set a plain object answers (#1717): assignment
 * and `Reflect.set` change what the api inherits from, place no member the api holds (`Object.hasOwn` stays false),
 * and announce no `impl:*` event, as the same write on a plain object changes that object's inheritance and places
 * nothing. Eager and lazy, async and live, permissions off and on.
 *
 * Fixture: `api_tests/api_test_root_placement` (the host writes on the api root itself).
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

const FORMS = ["assign", "reflectSet"];

describe.each(MATRIX)(
	"a `__proto__` write on the api root is the prototype set a plain object answers — $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;
		let events;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/**
		 * Load the fixture and record every public `impl:*` event from then on.
		 * @param {object} [extra] - Permission rules.
		 * @returns {Promise<object>} The api.
		 */
		async function load(extra = {}) {
			const config = { base: path.join(FIXTURE, "base"), mode, runtime, silent: true };
			if (permissions === "on") config.permissions = { mode: "on", policy: "allow", ...extra };
			api = await slothlet(config);
			events = [];
			for (const event of ["impl:created", "impl:changed", "impl:removed"])
				api.slothlet.lifecycle.on(event, (data) => events.push({ event, path: data.path, source: data.source }));
			return api;
		}

		/** The write each form makes, on the api and on a plain-object twin that answers the same write. */
		function writeProto(form, target, value) {
			if (form === "assign") target.__proto__ = value;
			else Reflect.set(target, "__proto__", value);
		}

		it.each(FORMS)("the host's %s of `__proto__` changes what the api inherits and announces nothing", async (form) => {
			await load();
			const first = { t: 1 };
			const twin = {};
			writeProto(form, api, first);
			writeProto(form, twin, first);
			expect(Object.hasOwn(api, "__proto__")).toBe(false);
			expect(Object.hasOwn(twin, "__proto__")).toBe(false);
			expect(Object.getPrototypeOf(api)).not.toBe(Object.prototype);
			expect(Object.getPrototypeOf(twin)).toBe(first);
			expect(api.t).toBe(1);
			expect(twin.t).toBe(1);
			expect(events).toEqual([]);
		});

		it.each(FORMS)("a second %s of `__proto__` replaces what the api inherits and still announces nothing", async (form) => {
			await load();
			const first = { t: 1 };
			const second = { t: 2 };
			const twin = {};
			writeProto(form, api, first);
			writeProto(form, twin, first);
			events.length = 0;
			writeProto(form, api, second);
			writeProto(form, twin, second);
			expect(Object.hasOwn(api, "__proto__")).toBe(false);
			expect(Object.getPrototypeOf(twin)).toBe(second);
			expect(api.t).toBe(2);
			expect(twin.t).toBe(2);
			expect(events).toEqual([]);
		});

		it.each(FORMS)("a member written after a %s of `__proto__` is announced as before", async (form) => {
			await load();
			writeProto(form, api, { t: 1 });
			events.length = 0;
			api.fresh = { v: 1 };
			expect(events).toEqual([{ event: "impl:created", path: ["fresh"], source: "runtime" }]);
		});
	}
);
