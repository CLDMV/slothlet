/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-table-standin-writes.test.vitest.mjs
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
 * @fileoverview #1761 — a stand-in a module was handed for another module's listener, written into the table of an
 * emitter of its own, stays a stand-in: written under a key of the table (`entry`), in a list written into the table
 * (`list`), in the emitter's whole table put in place by the write (`table`), and registered on the emitter with Node's
 * own `on` (`on`), read back in the writer's own module and run, and emitted on the emitter (`entry`, emitted). The
 * writer's own emitter is where its module code reaches the table raw, so what a write through its node takes off the
 * stand-in is what its code holds. A write takes a stand-in off only when the entry it stands for is already in the
 * table being written — the writer's own listener written back among them. Eager and lazy mode, async and live runtime,
 * precise and fast attribution; the rule refuses the leaf that registered the listener, and with the permission system
 * off or disabled the reader is handed the listener itself, as without slothlet.
 * @module tests/vitests/suites/permissions/permissions-emitter-table-standin-writes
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

/** The emitter a stand-in is kept from, and the emitter of the reader's own it is written into, each pair a shape. */
const PAIRS = [
	["plainAlone", "ownPlain"],
	["layAlone", "ownLay"],
	["layAlone", "ownPlain"]
];
const HOWS = ["entry", "list", "table", "on"];
const REFUSED_CALL = { refused: "PERMISSION_DENIED" };

describe.each(CROSS_MATRIX)(
	"Permissions > a stand-in written into an emitter of the reader's own (#1761) > $mode / $runtime / $attribution",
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
				["own", "plain"],
				["own", "lay"],
				["registrar", "reg"],
				["guest", "probe"]
			])
				await api[folder][file];
			await api.registrar.reg.register();
		};

		/** How many times the registrar's listeners have run. */
		const runs = () => globalThis.__s1761Runs ?? 0;

		it.each(PAIRS.flatMap(([source, own]) => HOWS.map((how) => [source, own, how])))(
			"a stand-in a refused module writes into an emitter of its own stays a stand-in: %s into %s by %s",
			async (source, own, how) => {
				const answer = {};
				for (const [mode, permissions] of Object.entries(MODES)) {
					await boot(permissions);
					const before = runs();
					expect(await api.guest.probe.keepStandin(source)).toBe("function");
					expect(await api.guest.probe.writeStandin(own, how)).toBe("written");
					answer[mode] = {
						run: await api.guest.probe.runWritten(own, how),
						emitted: how === "entry" ? await api.guest.probe.emitWritten(own) : undefined,
						after: runs()
					};
					await api.registrar.reg.clear();
					await api.slothlet.shutdown();
					api = undefined;
					answer[mode].before = before;
				}
				// With the permission system on the write stores the stand-in, whose every use is refused, so the
				// listener the registrar registered never runs out of the writer's own emitter. Off or disabled the
				// reader is handed the listener itself, and writing and running it is as without slothlet: the run of
				// what was written runs it, and so does the emit of the `entry` shape.
				const plainRun = answer.off.before + (how === "entry" ? 2 : 1);
				const held = {
					run: REFUSED_CALL,
					emitted: { refused: "PERMISSION_DENIED" },
					before: answer.deny.before,
					after: answer.deny.before
				};
				const plain = { run: "secret", emitted: "emitted", before: answer.off.before, after: plainRun };
				expect(answer).toEqual({
					deny: how === "entry" ? held : { ...held, emitted: undefined },
					off: how === "entry" ? plain : { ...plain, emitted: undefined },
					disabled:
						how === "entry"
							? { ...plain, before: answer.disabled.before, after: answer.disabled.before + (how === "entry" ? 2 : 1) }
							: { ...plain, before: answer.disabled.before, after: answer.disabled.before + 1, emitted: undefined }
				});
			}
		);

		it.each(PAIRS)("a stand-in read back through the node that wrote it is refused as it is read: %s into %s", async (source, own) => {
			await boot(MODES.deny);
			const before = runs();
			expect(await api.guest.probe.keepStandin(source)).toBe("function");
			expect(await api.guest.probe.writeStandin(own, "entry")).toBe("written");
			expect(await api.guest.probe.runWritten(own, "entry", "node")).toEqual(REFUSED_CALL);
			expect(runs()).toBe(before);
		});

		it.each(PAIRS)(
			"the reader's own listener written back into its emitter's table is stored as the table held it: %s into %s",
			async (source, own) => {
				await boot(MODES.deny);
				const before = runs();
				expect(await api.guest.probe.keepStandin(source)).toBe("function");
				// The reader registers a listener of its own, reads it back and writes it under another key: the entry it
				// stands for is in the table being written, so the write stores the emitter's own entry.
				expect(await api.guest.probe.ownWriteBackOn(own)).toBe(true);
				expect(runs()).toBe(before);
			}
		);
	}
);
