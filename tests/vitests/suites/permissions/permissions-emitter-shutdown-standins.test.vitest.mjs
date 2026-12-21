/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-shutdown-standins.test.vitest.mjs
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
 * @fileoverview #1761 — shutting an instance down after a module registered a stand-in for another module's listener on
 * an emitter of its own: the shutdown sweeps every emitter the instance tracked, and a sweep works on each emitter's own
 * state, never through a layer of slothlet's over it, so it never runs a read the rules refuse and never leaves the
 * tracked set behind. The shutdown after a stand-in registered with Node's own `on` run with the node as `this` resolves
 * for either shape of the reader's own node; one instance shutting down while another is still up leaves the last one's
 * shutdown clean; and an instance booted after one shut down shuts down clean in its turn. Eager and lazy mode, async
 * and live runtime, precise and fast attribution; with the permission system off no stand-in is handed, and the shutdown
 * is as without slothlet.
 * @module tests/vitests/suites/permissions/permissions-emitter-shutdown-standins
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_emitter_listeners_node_route/api");
const DENY_REGISTRAR = [{ caller: "guest.**", target: "registrar.**", effect: "deny" }];
const OFF = { mode: "off" };
const MATRIX = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MATRIX.push({ mode, runtime });
const CROSS_MATRIX = [];
for (const { mode, runtime } of MATRIX) for (const attribution of ["precise", "fast"]) CROSS_MATRIX.push({ mode, runtime, attribution });

/** Each emitter of the reader's own a stand-in is registered on, with the shape of its node. */
const OWN = ["ownPlain", "ownLay"];

describe.each(CROSS_MATRIX)(
	"Permissions > a shutdown after a stand-in registered on an emitter of the reader's own (#1761) > $mode / $runtime / $attribution",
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

		it.each(OWN)("the shutdown resolves after a stand-in registered on the reader's own emitter: %s", async (own) => {
			await boot({ policy: "allow", rules: DENY_REGISTRAR });
			expect(await api.guest.probe.keepStandin("plainAlone")).toBe("function");
			expect(await api.guest.probe.registerStandinOnOwn(own)).toBe("registered");
			await api.registrar.reg.clear();
			await expect(api.slothlet.shutdown()).resolves.toBeUndefined();
			api = undefined;
		});

		it.each(OWN)("the shutdown resolves with another instance shut down first: %s", async (own) => {
			await boot({ policy: "allow", rules: DENY_REGISTRAR });
			expect(await api.guest.probe.keepStandin("plainAlone")).toBe("function");
			expect(await api.guest.probe.registerStandinOnOwn(own)).toBe("registered");
			// A second instance shutting down first runs no sweep, so the first instance's shutdown is the one that does.
			const second = await slothlet({ base: BASE, mode: settings.mode, runtime: settings.runtime, silent: true });
			await second.slothlet.shutdown();
			await api.registrar.reg.clear();
			await expect(api.slothlet.shutdown()).resolves.toBeUndefined();
			api = undefined;
		});

		it.each(OWN)("an instance booted after a shutdown shuts down clean in its turn: %s", async (own) => {
			await boot({ policy: "allow", rules: DENY_REGISTRAR });
			expect(await api.guest.probe.keepStandin("plainAlone")).toBe("function");
			expect(await api.guest.probe.registerStandinOnOwn(own)).toBe("registered");
			await api.registrar.reg.clear();
			await expect(api.slothlet.shutdown()).resolves.toBeUndefined();
			// The instance booted after it sweeps its own tracked emitters, and every later shutdown is as clean.
			await boot({ policy: "allow", rules: DENY_REGISTRAR });
			await api.registrar.reg.clear();
			await expect(api.slothlet.shutdown()).resolves.toBeUndefined();
			api = undefined;
		});

		it.each(OWN)("the shutdown resolves with the permission system off: %s", async (own) => {
			await boot(OFF);
			expect(await api.guest.probe.keepStandin("plainAlone")).toBe("function");
			expect(await api.guest.probe.registerStandinOnOwn(own)).toBe("registered");
			await api.registrar.reg.clear();
			await expect(api.slothlet.shutdown()).resolves.toBeUndefined();
			api = undefined;
		});
	}
);
