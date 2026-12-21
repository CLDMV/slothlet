/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-table-frozen.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T03:15:39-08:00 (1797851739)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1761 — a module the rules refuse the leaf that registered a listener fixing the listener table of an
 * emitter node in place: `Object.freeze`, `Object.seal`, and `Object.defineProperty` of a listener read-only. A fixed
 * member is answered as it is held to every reader, and no reader may be handed the listener another module registered,
 * so the fix of a listener entry is refused and the table is left as it was: every read of the listener answers a
 * stand-in whose every use is refused, and the module that registered it still takes it off. Eager and lazy mode, async
 * and live runtime, precise and fast attribution; with the permission system off or disabled nothing is held, so the
 * fix takes and the reads hand the listener itself, as without slothlet.
 * @module tests/vitests/suites/permissions/permissions-emitter-table-frozen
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

/** Each emitter the guest fixes the table of, with the shape of its node. */
const EMITTERS = { plainAlone: (api) => api.plain.alone, layAlone: (api) => api.lay.alone };
const HOWS = ["freeze", "seal", "define"];
const REFUSED_CALL = { refused: "PERMISSION_DENIED" };

describe.each(CROSS_MATRIX)(
	"Permissions > a listener table a refused module fixes in place (#1761) > $mode / $runtime / $attribution",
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

		it.each(HOWS.flatMap((how) => Object.keys(EMITTERS).map((name) => [name, how])))(
			"fixing the table is refused and the listener is answered as a stand-in by every read: %s by %s",
			async (name, how) => {
				const answer = {};
				for (const [mode, permissions] of Object.entries(MODES)) {
					await boot(permissions);
					const fixed = await api.guest.probe.fixTable(name, how);
					const reads = await api.guest.probe.fixedReads(name);
					answer[mode] = { fixed, reads };
					await api.registrar.reg.clear();
					await api.slothlet.shutdown();
					api = undefined;
				}
				// With the permission system on the fix is refused — a fixed member is answered as it is held to every
				// reader, and the listener another module registered is none the reader may have — so the table is left as
				// it was and every read answers a stand-in. Off or disabled nothing is held: the fix takes and the reads
				// hand the listener itself, as without slothlet.
				expect(answer).toEqual({
					deny: { fixed: { refused: "TypeError" }, reads: { member: REFUSED_CALL, descriptor: REFUSED_CALL, values: REFUSED_CALL } },
					off: { fixed: true, reads: { member: "secret", descriptor: "secret", values: "secret" } },
					disabled: { fixed: true, reads: { member: "secret", descriptor: "secret", values: "secret" } }
				});
			}
		);

		it.each(Object.keys(EMITTERS))("the module that registered the listener still takes it off after a refused fix: %s", async (name) => {
			await boot(MODES.deny);
			expect(await api.guest.probe.fixTable(name, "freeze")).toEqual({ refused: "TypeError" });
			expect(await api.registrar.reg.clear()).toBe("cleared");
			expect(EMITTERS[name](api).listenerCount("evt")).toBe(0);
		});
	}
);
