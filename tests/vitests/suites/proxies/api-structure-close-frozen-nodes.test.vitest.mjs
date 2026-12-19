/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/api-structure-close-frozen-nodes.test.vitest.mjs
 *	@Date: 2026-12-14T07:42:40-08:00 (1797262960)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T07:42:40-08:00 (1797262960)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What the freeze option holds, on the host's route and on a module's own `self` (#1259). With
 * `api.mutations.freeze` on, a close of an api node applies and reads closed: on a loaded folder, a loaded file,
 * and the end of a chain; on an unloaded file node before its load, and it survives the load; on a chain member
 * below a loaded folder, and it holds; and on a stand-in kept from before the node's load, whose listing still
 * answers and whose members can no longer be removed. Two gaps stay open and are pinned expected-fail (#1521):
 * the close of an unmaterialized folder node itself throws instead of applying, and a close queued below an
 * unloaded node — a folder's own extensibility, or a freeze of a file below it — is dropped when that node
 * materializes.
 * @module tests/vitests/suites/proxies/api-structure-close-frozen-nodes
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_structure_close_frozen/api");
const PROBE = resolve("api_tests/api_test_structure_close_frozen_probe/api");
const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];

/**
 * What a change answers: `ok`, or the code (or name and message) of what it threw.
 * @param {Function} change - The change.
 * @returns {string} The answer.
 */
const answer = (change) => {
	try {
		change();
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
};

describe.each(MODES)("closes the freeze option holds — $mode", (mode) => {
	describe.each(RUNTIMES)("$runtime", (runtime) => {
		let api;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/** Load the instance with the freeze option on and mount the module that closes through its own `self`. */
		const load = async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, api: { mutations: { freeze: true } } });
			await api.slothlet.api.add("probe", PROBE, { id: "probe" });
		};

		it("freezes a loaded folder node — the host's route", async () => {
			await load();
			await api.top;
			expect(answer(() => Object.freeze(api.top))).toBe("ok");
			expect(Object.isFrozen(api.top)).toBe(true);
		});

		it("freezes a loaded folder node — the module's route", async () => {
			await load();
			await api.top;
			expect(await api.probe.closer.close("top", "freeze")).toBe("ok");
			expect(Object.isFrozen(api.top)).toBe(true);
		});

		it("seals a loaded file node — the host's route", async () => {
			await load();
			await api.leaf;
			expect(answer(() => Object.seal(api.leaf))).toBe("ok");
			expect(Object.isSealed(api.leaf)).toBe(true);
		});

		it("seals a loaded file node — the module's route", async () => {
			await load();
			await api.leaf;
			expect(await api.probe.closer.close("leaf", "seal")).toBe("ok");
			expect(Object.isSealed(api.leaf)).toBe(true);
		});

		it("freezes the end of a chain — the host's route", async () => {
			await load();
			await api.top.mid;
			expect(answer(() => Object.freeze(api.top.mid.deep))).toBe("ok");
			expect(Object.isFrozen(api.top.mid.deep)).toBe(true);
		});

		it("freezes the end of a chain — the module's route", async () => {
			await load();
			await api.top.mid;
			expect(await api.probe.closer.close("top.mid.deep", "freeze")).toBe("ok");
			expect(Object.isFrozen(api.top.mid.deep)).toBe(true);
		});

		it.skipIf(mode !== "lazy")("freezes an unloaded file node before its load, and it holds — the host's route", async () => {
			await load();
			expect(answer(() => Object.freeze(api.leaf))).toBe("ok");
			expect(Object.isFrozen(api.leaf)).toBe(true);
			await api.leaf;
			expect(Object.isFrozen(api.leaf)).toBe(true);
		});

		it.skipIf(mode !== "lazy")("freezes an unloaded file node before its load, and it holds — the module's route", async () => {
			await load();
			expect(await api.probe.closer.close("leaf", "freeze")).toBe("ok");
			expect((await api.probe.closer.state("leaf")).frozen).toBe(true);
			await api.leaf;
			expect(Object.isFrozen(api.leaf)).toBe(true);
		});

		it.skipIf(mode !== "lazy")("freezes a chain member below a loaded folder, and it holds — the host's route", async () => {
			await load();
			await api.top;
			expect(answer(() => Object.freeze(api.top.mid.deep))).toBe("ok");
			expect(Object.isFrozen(api.top.mid.deep)).toBe(true);
		});

		it.skipIf(mode !== "lazy").fails("the module's close of a chain member below an unloaded folder is dropped (#1521)", async () => {
			await load();
			await api.top;
			// The module materializes the member itself and reads the state in the same call (`closeState`): the
			// close its run makes on the not-yet-loaded member is queued and dropped when the folder materializes,
			// where the host's own close of the same member holds (the row above).
			expect(await api.probe.closer.closeState("top.mid.deep", "freeze")).toMatchObject({
				answer: "ok",
				state: { frozen: true }
			});
		});

		it.skipIf(mode !== "lazy")(
			"closes a stand-in kept from before the load; the listing answers and the member stays — the host's route",
			async () => {
				await load();
				const held = api.closer;
				await api.closer;
				expect(answer(() => Object.freeze(held))).toBe("ok");
				expect(Object.isFrozen(held)).toBe(true);
				expect(Object.keys(held)).toContain("close");
				expect(() => {
					delete held.close;
				}).toThrow(TypeError);
			}
		);

		it.skipIf(mode !== "lazy")(
			"closes a stand-in kept from before the load; the listing answers and the member stays — the module's route",
			async () => {
				await load();
				expect(await api.probe.closer.keep("closer")).toBe("ok");
				await api.closer;
				expect(await api.probe.closer.close("held", "freeze")).toBe("ok");
				expect((await api.probe.closer.state("held")).frozen).toBe(true);
				expect((await api.probe.closer.list("held")).names).toContain("close");
				expect(await api.probe.closer.remove("held", "close")).toMatch(/^TypeError/);
			}
		);

		it.skipIf(mode !== "lazy").fails("closing an unmaterialized folder node itself does not hold yet (#1521)", async () => {
			await load();
			await api.top;
			expect(answer(() => Object.seal(api.top.mid))).toBe("ok");
			expect(Object.isSealed(api.top.mid)).toBe(true);
		});

		it.skipIf(mode !== "lazy").fails("a close queued below an unloaded node is dropped when the node materializes (#1521)", async () => {
			await load();
			expect(Reflect.preventExtensions(api.top.mid)).toBe(true);
			expect(Object.isExtensible(api.top.mid)).toBe(false);
			await api.top;
			expect(Object.isExtensible(api.top.mid)).toBe(false);
			// The freeze kind of the same gap: queued below the unloaded folder, dropped when it materializes.
			expect(answer(() => Object.freeze(api.top.mid.deep))).toBe("ok");
			expect(Object.isFrozen(api.top.mid.deep)).toBe(true);
		});
	});
});
