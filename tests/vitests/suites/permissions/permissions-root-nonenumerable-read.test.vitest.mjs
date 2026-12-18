/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-root-nonenumerable-read.test.vitest.mjs
 *	@Date: 2026-12-17T21:55:47-08:00 (1797573347)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-17T21:59:26-08:00 (1797573566)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Every member the host defines on the api root is read through the read gate, enumerable or not:
 * a non-enumerable data member and a non-enumerable accessor are refused a reader no rule allows, as the
 * enumerable ones beside them and as a member of any node one level down are.
 *
 * @description
 * Fixture `api_test_root_nonenumerable_read`: an object root (its `plain.mjs` exports `plain`) and a `reader` module whose
 * `read(name)` answers `self[name]` (or `"threw:<code>"`) and whose `readPath(node, name)` reads one level down.
 * The host defines `shown` / `shownAcc` (enumerable) and `hidden` / `hiddenAcc` (non-enumerable) on the api root,
 * and `nodeShown` / `nodeHidden` on the `nested` module's node. Under `defaultPolicy: "deny"` the reader is
 * refused all of them, whatever the member's enumerability; a rule allowing the reader `**` answers every one of
 * them. Eager and lazy, async and live, both attributions.
 * @module tests/vitests/suites/permissions/permissions-root-nonenumerable-read
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_root_nonenumerable_read");
const DENIED = "threw:PERMISSION_DENIED";
const SECRET = "S";

const matrix = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ mode, runtime, attribution })))
);

describe.each(matrix)(
	"a non-enumerable member of the api root is read through the read gate > $mode / $runtime / $attribution",
	({ mode, runtime, attribution }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		/**
		 * Build the instance, define the root's and the node's members, add the reader.
		 * @param {Array<object>} rules - The permission rules.
		 * @returns {Promise<object>} The instance.
		 */
		const build = async (rules) => {
			api = await slothlet({
				base: FIXTURE,
				mode,
				runtime,
				silent: true,
				permissions: { policy: "deny", caller: { attribution }, rules }
			});
			Object.defineProperty(api, "hidden", { value: SECRET, enumerable: false, configurable: true });
			Object.defineProperty(api, "shown", { value: SECRET, enumerable: true, configurable: true });
			Object.defineProperty(api, "hiddenAcc", { get: () => SECRET, enumerable: false, configurable: true });
			Object.defineProperty(api, "shownAcc", { get: () => SECRET, enumerable: true, configurable: true });
			await api.slothlet.api.add("nested", join(FIXTURE, "nested"), { id: "nested" });
			await api.nested;
			Object.defineProperty(api.nested, "nodeHidden", { value: "N", enumerable: false, configurable: true });
			Object.defineProperty(api.nested, "nodeShown", { value: "N", enumerable: true, configurable: true });
			await api.slothlet.api.add("reader", join(FIXTURE, "reader.mjs"), { id: "reader" });
			await api.reader;
			return api;
		};

		it("refuses a reader no rule allows an enumerable member of the root, as a node's member is", async () => {
			await build([]);
			expect(await api.reader.read("plain")).toBe(DENIED);
			expect(await api.reader.read("shown")).toBe(DENIED);
			expect(await api.reader.read("shownAcc")).toBe(DENIED);
		});

		it("refuses the same reader a non-enumerable member of the root, data or accessor", async () => {
			await build([]);
			expect(await api.reader.read("hidden")).toBe(DENIED);
			expect(await api.reader.read("hiddenAcc")).toBe(DENIED);
		});

		it("refuses the same reader a non-enumerable member of a node one level down", async () => {
			await build([]);
			expect(await api.reader.readPath("nested", "nodeShown")).toBe(DENIED);
			expect(await api.reader.readPath("nested", "nodeHidden")).toBe(DENIED);
		});

		it("leaves the refused members out of the reader's listing, enumerable or not", async () => {
			await build([]);
			const keys = await api.reader.keys();
			expect(keys).not.toContain("plain");
			expect(keys).not.toContain("shown");
			expect(keys).not.toContain("shownAcc");
			expect(keys).not.toContain("hidden");
			expect(keys).not.toContain("hiddenAcc");
		});

		it("answers a reader a rule allows as plain JS does, whatever the member's enumerability", async () => {
			await build([{ caller: "reader.**", target: "**", effect: "allow" }]);
			expect(await api.reader.read("plain")).toBe("PLAIN");
			expect(await api.reader.read("shown")).toBe(SECRET);
			expect(await api.reader.read("hidden")).toBe(SECRET);
			expect(await api.reader.read("hiddenAcc")).toBe(SECRET);
			// A non-enumerable member is non-enumerable to the reader too, as plain JS holds it.
			const keys = await api.reader.keys();
			expect(keys).not.toContain("hidden");
			expect(keys).not.toContain("hiddenAcc");
		});

		it("still reads the host everything it defined, whatever the member's enumerability", async () => {
			await build([]);
			expect(api.plain).toBe("PLAIN");
			expect(api.shown).toBe(SECRET);
			expect(api.hidden).toBe(SECRET);
			expect(api.shownAcc).toBe(SECRET);
			expect(api.hiddenAcc).toBe(SECRET);
		});
	}
);
