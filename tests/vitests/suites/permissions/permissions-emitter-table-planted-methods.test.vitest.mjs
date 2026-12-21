/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-table-planted-methods.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T03:15:40-08:00 (1797851740)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1761 — what the listener table of an emitter node holds when a module's write puts a method of its own
 * where Node calls it with the listener it registers: a list of the module's own with a `push` of its own, written
 * under an event by an assignment or `Object.defineProperty`, a table of the module's own put in place of the emitter's
 * holding that list, an array-like object of the module's own, a `push` of the module's own put on a list the table
 * holds, and a prototype of the module's own with a `push` on it given to a list the table holds. A list the module
 * writes is stored as a copy of its index entries and its data members that are no function, so no function of the
 * module's under another key than an index reaches the emitter, and the methods of an object or prototype of the
 * module's run with what the module may have of the listener — a stand-in every use of which is refused, its body
 * never running — never the listener itself. Eager and lazy mode, async and live runtime, precise and fast attribution;
 * the rule refuses the leaf that registered the listener, and with the permission system off or disabled nothing is
 * held, so the module's hook gets the listener itself, as without slothlet.
 * @module tests/vitests/suites/permissions/permissions-emitter-table-planted-methods
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_emitter_listeners_node_route/api");
const DENY_REGISTRAR = [{ caller: "guest.**", target: "registrar.**", effect: "deny" }];
const MODES = {
	deny: { policy: "allow", rules: DENY_REGISTRAR },
	off: { mode: "off" },
	disabled: { mode: "disabled" }
};
const MATRIX = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MATRIX.push({ mode, runtime });
const CROSS_MATRIX = [];
for (const { mode, runtime } of MATRIX) for (const attribution of ["precise", "fast"]) CROSS_MATRIX.push({ mode, runtime, attribution });

/** Each emitter the guest plants on, with the shape of its node. */
const EMITTERS = { plainAlone: (api) => api.plain.alone, layAlone: (api) => api.lay.alone };
const HOWS = ["array", "arrayDefine", "table", "object", "list", "proto"];
const REFUSED_CALL = { refused: "PERMISSION_DENIED" };

describe.each(CROSS_MATRIX)(
	"Permissions > a listener table holding a method a module planted (#1761) > $mode / $runtime / $attribution",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.registrar.reg.clear();
			await api?.slothlet.shutdown();
			api = undefined;
		});

		/**
		 * Boot the fixture, load every node and register the registrar's listeners.
		 * @param {object} permissions - The permissions config, without the attribution.
		 * @returns {Promise<void>}
		 */
		const boot = async (permissions) => {
			api = await slothlet({
				base: BASE,
				mode: settings.mode,
				runtime: settings.runtime,
				silent: true,
				permissions: { ...permissions, caller: { attribution: settings.attribution } }
			});
			for (const [folder, file] of [
				["lay", "alone"],
				["plain", "alone"],
				["registrar", "reg"],
				["guest", "probe"]
			])
				await api[folder][file];
			await api.registrar.reg.register();
		};

		/** How many times the registrar's listeners have run. */
		const runs = () => globalThis.__s1761Runs ?? 0;

		it.each(HOWS.flatMap((how) => Object.keys(EMITTERS).map((name) => [name, how])))(
			"a method a refused module plants is never handed the listener itself: %s by %s",
			async (name, how) => {
				const answer = {};
				for (const [mode, permissions] of Object.entries(MODES)) {
					await boot(permissions);
					const before = runs();
					expect(await api.guest.probe.plant(name, how)).toBe("planted");
					await api.registrar.reg.register();
					answer[mode] = { out: await api.guest.probe.plantedOut(), after: runs() };
					await api.registrar.reg.clear();
					await api.slothlet.shutdown();
					api = undefined;
					answer[mode].before = before;
				}
				// With the permission system on, a copy of the module's list holds only its index entries and its data
				// members that are no function, so the planted `push` never reaches the emitter, and the methods of an
				// object or prototype of the module's run with a stand-in that refuses every use. Off or disabled, the
				// module's hook is called with the listener itself, as without slothlet, and it runs it.
				const heldCopy = { ran: false, run: undefined };
				const heldMethod = { ran: true, run: REFUSED_CALL };
				const plain = { ran: true, run: "secret" };
				expect(answer).toEqual({
					deny: {
						out: ["array", "arrayDefine", "table"].includes(how) ? heldCopy : heldMethod,
						before: answer.deny.before,
						after: answer.deny.before
					},
					off: { out: plain, before: answer.off.before, after: answer.off.before + 1 },
					disabled: { out: plain, before: answer.disabled.before, after: answer.disabled.before + 1 }
				});
			}
		);

		it.each(["array", "arrayDefine", "table"].flatMap((how) => Object.keys(EMITTERS).map((name) => [name, how])))(
			"the listener the registrar registers on a table a refused module copied into is still there and runs: %s by %s",
			async (name, how) => {
				await boot(MODES.deny);
				const before = runs();
				expect(await api.guest.probe.plant(name, how)).toBe("planted");
				await api.registrar.reg.register();
				// The host sees plain JS: the emitter holds the three listeners the table reports, and emitting runs them.
				const emitter = EMITTERS[name](api);
				expect(emitter.listenerCount("evt")).toBe(3);
				emitter.emit("evt");
				expect(runs()).toBe(before + 1);
			}
		);
	}
);
