/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-registrar-owner.test.vitest.mjs
 *	@Date: 2026-12-21T14:13:13-08:00 (1797891193)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T14:42:43-08:00 (1797892963)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 — the module a listener registered through an emitter node runs for: `self.bus.plain.on(...)`
 * is the registering module's registration, not the emitter node's, so the listener runs for the module that made the
 * call. A module denied the registering module is refused the listener's use through every table reader, a module
 * denied the emitter node is refused the readers, and with the permission system off the listener is handed and runs.
 *
 * @module tests/vitests/suites/permissions/permissions-emitter-registrar-owner
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_emitter_registrar_owner");

/** The reader is closed to the module that registered the listener. */
const DENY_REGISTRAR = [{ caller: "guest.**", target: "registrar.**", effect: "deny" }];

/** The reader is closed to the emitter's node. */
const DENY_BUS = [{ caller: "guest.**", target: "bus.**", effect: "deny" }];

/** The registering module's code may not read the module the listener's body reads. */
const DENY_REGISTRAR_VAULT = [{ caller: "registrar.**", target: "vault.**", effect: "deny" }];

/** The emitter node's code may not read the module the listener's body reads. */
const DENY_BUS_VAULT = [{ caller: "bus.**", target: "vault.**", effect: "deny" }];

/** The shapes of emitter node, alone in its file or with named exports beside it. */
const SHAPES = ["plain", "lay"];

/** The ways of reading a listener table. */
const READERS = ["listeners", "rawListeners", "getEventListeners"];

/** One row per shape and reader. */
const SHAPE_READS = SHAPES.flatMap((shape) => READERS.map((reader) => [shape, reader]));

describe.each(getMatrixConfigs())(
	"Permissions > the module a listener registered through an emitter node runs for (#700) > $name",
	({ config }) => {
		let api;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
			globalThis.__registrarOwnerRuns = 0;
			globalThis.__registrarOwnerResults = [];
		});

		/**
		 * Build an instance over the fixture.
		 * @param {Array<{caller: string, target: string, effect: string}>|null} rules - The rules, or `null` for the
		 *   permission system off.
		 * @returns {Promise<object>} The api.
		 */
		const build = async (rules) => {
			api = await slothlet({ ...config, base: DIR, ...(rules ? { permissions: { policy: "allow", rules } } : {}) });
			return api;
		};

		/**
		 * Have the registrar register its listener on one of the emitter nodes, through the node.
		 * @param {string} shape - The emitter node, `"plain"` or `"lay"`.
		 * @returns {Promise<void>}
		 */
		const load = async (shape) => {
			await (shape === "plain" ? api.bus.plain : api.bus.lay);
			await api.registrar.reg.register(shape);
		};

		/**
		 * Run one shape in the guest module.
		 * @param {string} shape - The emitter node.
		 * @param {string} reader - The table reader.
		 * @returns {Promise<{stage: string, value?: *, error?: string}>} What the read and the entry did.
		 */
		const attempt = (shape, reader) => withSuppressedSlothletErrorOutput(() => api.guest.probe.attempt(shape, reader));

		/**
		 * Have the host emit the event the registrar's listener sits on, and wait for the listener's own run to settle:
		 * the listener awaits its guarded read, so its answer is in only once its run is done.
		 * @param {string} shape - The emitter node.
		 * @returns {Promise<void>}
		 */
		const emit = async (shape) => {
			(shape === "plain" ? api.bus.plain : api.bus.lay).emit("evt");
			while ((globalThis.__registrarOwnerPending ?? 0) > 0) await new Promise((resolve) => setImmediate(resolve));
		};

		/** How many times the registered listener has run. */
		const runs = () => globalThis.__registrarOwnerRuns ?? 0;

		/** What the listener's body answered on its last run. */
		const lastResult = () => globalThis.__registrarOwnerResults?.[globalThis.__registrarOwnerResults.length - 1] ?? null;

		it.each(SHAPE_READS)(
			"a module denied the registering module is refused the listener registered through the node: %s via %s",
			async (shape, reader) => {
				await build(DENY_REGISTRAR);
				await load(shape);
				const before = runs();
				const answer = await attempt(shape, reader);
				// The listener is the registering module's code, so its use is decided as a call of that module's node, which
				// the rule refuses: handed as a stand-in that refuses every use, its body never runs.
				expect(answer, `${shape} via ${reader}`).toEqual({ stage: "call", error: "PERMISSION_DENIED" });
				expect(runs(), `${shape} via ${reader}`).toBe(before);
			}
		);

		it.each(SHAPE_READS)("a module denied the emitter node is refused the table readers: %s via %s", async (shape, reader) => {
			await build(DENY_BUS);
			await load(shape);
			const answer = await attempt(shape, reader);
			// The readers are members of the node, as on an emitter alone in its file, and the rule refuses them.
			expect(answer, `${shape} via ${reader}`).toEqual({ stage: "read", error: "PERMISSION_DENIED" });
		});

		it.each(SHAPE_READS)(
			"with the permission system off the listener registered through the node is handed and runs: %s via %s",
			async (shape, reader) => {
				await build(null);
				await load(shape);
				const before = runs();
				const answer = await attempt(shape, reader);
				// Nothing is held, and the listener runs for the module that registered it.
				expect(answer, `${shape} via ${reader}`).toEqual({ stage: "call", value: "vault" });
				expect(runs(), `${shape} via ${reader}`).toBe(before + 1);
			}
		);

		it.each(SHAPES)("a listener registered through the node runs for the module that made the call: %s", async (shape) => {
			await build(DENY_REGISTRAR_VAULT);
			await load(shape);
			const before = runs();
			await emit(shape);
			// The body's read is the registering module's, and the rule refuses it.
			expect(runs(), shape).toBe(before + 1);
			expect(lastResult(), shape).toBe("PERMISSION_DENIED");
		});

		it.each(SHAPES)("a listener registered through the node does not run for the emitter node's code: %s", async (shape) => {
			await build(DENY_BUS_VAULT);
			await load(shape);
			const before = runs();
			await emit(shape);
			// The listener is the registering module's code, not the node's: a rule on the node does not refuse it.
			expect(runs(), shape).toBe(before + 1);
			expect(lastResult(), shape).toBe("vault");
		});

		it.each(SHAPES)("with the permission system off a listener registered through the node runs and reads: %s", async (shape) => {
			await build(null);
			await load(shape);
			const before = runs();
			await emit(shape);
			expect(runs(), shape).toBe(before + 1);
			expect(lastResult(), shape).toBe("vault");
		});
	}
);
