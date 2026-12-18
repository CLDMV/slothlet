/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-root-nonenumerable-read.test.vitest.mjs
 *	@Date: 2026-12-17T21:55:47-08:00 (1797573347)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T14:00:24-08:00 (1797631224)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Every member the host defines on the api root is read through the read gate, enumerable or not,
 * string key or symbol: a non-enumerable data member and a non-enumerable accessor are refused a reader no rule
 * allows, as the enumerable ones beside them and as a member of any node one level down are. An accessor's getter
 * runs no time for a refused reader, and its description is still given, holding refusing halves; the framework's
 * own protocol symbols are read as plain JS reads them.
 *
 * @description
 * Fixture `api_test_root_nonenumerable_read`: an object root (its `plain.mjs` exports `plain`) and a `reader` module whose
 * `read(name)` answers `self[name]` (or `"threw:<code>"`), whose `readPath(node, name)` reads one level down, whose
 * `descriptorOf(name)` describes a member and whose `callGetter(name)` / `callSetter(name, value)` run the halves a
 * description holds. The host defines `shown` / `shownAcc` (enumerable) and `hidden` / `hiddenAcc` / `gatedAcc`
 * (non-enumerable) on the api root — the accessors count their runs — and `Symbol.for("hs")` (data) and
 * `Symbol.for("ha")` (accessor) beside them, and `nodeShown` / `nodeHidden` on the `nested` module's node. Under
 * `defaultPolicy: "deny"` the reader is refused all of them, whatever the member's enumerability or key; a rule
 * allowing the reader `**` answers every one of them. Eager and lazy, async and live, both attributions.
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
		let calls;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		/**
		 * Build the instance, define the root's and the node's members, add the reader. The accessors count their
		 * runs into `calls`, so a row can assert a refused getter ran no time.
		 * @param {Array<object>} rules - The permission rules.
		 * @returns {Promise<object>} The instance.
		 */
		const build = async (rules) => {
			calls = { hiddenAcc: 0, shownAcc: 0, gatedAcc: 0, gatedSet: 0, symbolAcc: 0 };
			api = await slothlet({
				base: FIXTURE,
				mode,
				runtime,
				silent: true,
				permissions: { policy: "deny", caller: { attribution }, rules }
			});
			Object.defineProperty(api, "hidden", { value: SECRET, enumerable: false, configurable: true });
			Object.defineProperty(api, "shown", { value: SECRET, enumerable: true, configurable: true });
			Object.defineProperty(api, "hiddenAcc", {
				get: () => {
					calls.hiddenAcc++;
					return SECRET;
				},
				enumerable: false,
				configurable: true
			});
			Object.defineProperty(api, "shownAcc", {
				get: () => {
					calls.shownAcc++;
					return SECRET;
				},
				enumerable: true,
				configurable: true
			});
			Object.defineProperty(api, "gatedAcc", {
				get: () => {
					calls.gatedAcc++;
					return SECRET;
				},
				set: () => {
					calls.gatedSet++;
				},
				enumerable: false,
				configurable: true
			});
			Object.defineProperty(api, Symbol.for("hs"), { value: SECRET, enumerable: true, configurable: true });
			// A member the root holds under one of the framework's own protocol symbols is read as plain JS reads it,
			// whatever the rules say (see the protocol row).
			Object.defineProperty(api, Symbol.isConcatSpreadable, { value: SECRET, enumerable: true, configurable: true });
			Object.defineProperty(api, Symbol.for("ha"), {
				get: () => {
					calls.symbolAcc++;
					return SECRET;
				},
				enumerable: true,
				configurable: true
			});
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

		it("leaves the refused members out of the reader's listing, enumerable or not, string key or symbol", async () => {
			await build([]);
			const listed = await api.reader.ownKeysOf();
			expect(listed).not.toContain("plain");
			expect(listed).not.toContain("shown");
			expect(listed).not.toContain("shownAcc");
			expect(listed).not.toContain("hidden");
			expect(listed).not.toContain("hiddenAcc");
			expect(listed).not.toContain("gatedAcc");
			expect(listed).not.toContain("Symbol(hs)");
			expect(listed).not.toContain("Symbol(ha)");
		});

		it("refuses a reader's read of an accessor without running its getter", async () => {
			await build([]);
			expect(await api.reader.read("shownAcc")).toBe(DENIED);
			expect(await api.reader.read("hiddenAcc")).toBe(DENIED);
			expect(calls.shownAcc).toBe(0);
			expect(calls.hiddenAcc).toBe(0);
		});

		it("describes an accessor of the root and refuses to run the getter its description holds, enumerable or not", async () => {
			await build([]);
			const shown = await api.reader.descriptorOf("shownAcc");
			const hidden = await api.reader.descriptorOf("hiddenAcc");
			expect(shown.hasGet).toBe(true);
			expect(shown.enumerable).toBe(true);
			expect(hidden.hasGet).toBe(true);
			expect(hidden.enumerable).toBe(false);
			expect(await api.reader.callGetter("shownAcc")).toBe(DENIED);
			expect(await api.reader.callGetter("hiddenAcc")).toBe(DENIED);
			expect(calls.shownAcc).toBe(0);
			expect(calls.hiddenAcc).toBe(0);
		});

		it("refuses to run the setter an accessor's description holds", async () => {
			await build([]);
			const described = await api.reader.descriptorOf("gatedAcc");
			expect(described.hasGet).toBe(true);
			expect(described.hasSet).toBe(true);
			expect(await api.reader.callSetter("gatedAcc", "V")).toBe(DENIED);
			expect(calls.gatedSet).toBe(0);
		});

		it("refuses a symbol-keyed member of the root, data or accessor", async () => {
			await build([]);
			expect(await api.reader.readSymbol()).toBe(DENIED);
			expect(await api.reader.readSymbolAccessor()).toBe(DENIED);
			expect(calls.symbolAcc).toBe(0);
		});

		it("describes a symbol-keyed accessor and refuses to run the getter its description holds", async () => {
			await build([]);
			const described = await api.reader.symbolAccessorDescriptor();
			expect(described.hasGet).toBe(true);
			expect(await api.reader.callSymbolGetter()).toBe(DENIED);
			expect(calls.symbolAcc).toBe(0);
		});

		it("reads the framework's own protocol symbols as plain JS does, whatever the rules say", async () => {
			await build([]);
			expect(await api.reader.protocolRead("toPrimitive")).toBe("none");
			expect(await api.reader.protocolRead("isConcatSpreadable")).toBe(SECRET);
		});

		it("answers a reader a rule allows as plain JS does, whatever the member's enumerability", async () => {
			await build([{ caller: "reader.**", target: "**", effect: "allow" }]);
			expect(await api.reader.read("plain")).toBe("PLAIN");
			expect(await api.reader.read("shown")).toBe(SECRET);
			expect(await api.reader.read("hidden")).toBe(SECRET);
			expect(await api.reader.read("hiddenAcc")).toBe(SECRET);
			// A rule the reader allows answers a symbol-keyed member as it answers a string-keyed one.
			expect(await api.reader.readSymbol()).toBe(SECRET);
			expect(await api.reader.readSymbolAccessor()).toBe(SECRET);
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
