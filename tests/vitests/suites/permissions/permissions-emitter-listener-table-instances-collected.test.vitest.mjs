/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-listener-table-instances-collected.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1761 — an emitter that outlives the instances whose modules read its listener table keeps none of
 * them: the views of the table each instance's modules were handed, and the stand-ins of its listeners, go with the
 * instance once it shuts down.
 *
 * @description
 * Fixture `api_test_emitter_table_lifetime`: one emitter the host makes before any instance boots, held by the nodes
 * `bus.plain` (alone in its file) and `bus.lay` (a layer). Each of 50 instances
 * in turn has its registrar register a listener, its guest read the table at every place (outside a run, the host's
 * runs with full and with partial isolation, and one the guest opens itself) through each node by `_events`, its registrar take the listener off, and shuts
 * down. A listener the host keeps on the emitter keeps the same table on it the whole time. After a forced collection
 * no instance is left. Under a rule refusing the registrar (so the guest is handed stand-ins) and with the permission
 * system off; eager and lazy mode, the live runtime, both attributions. The async runtime is left out: under the test runner its instances are
 * not collected even when the guest reads nothing at all, so a row there would not measure the tables.
 *
 * The collection is forced with `--expose-gc` set at run time; nothing waits on a timer.
 * @module tests/vitests/suites/permissions/permissions-emitter-listener-table-instances-collected
 */

import { describe, it, expect } from "vitest";
import { resolve } from "node:path";
import { EventEmitter } from "node:events";
import vm from "node:vm";
import v8 from "node:v8";
import slothlet from "@cldmv/slothlet";
import { withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

const BASE = resolve("api_tests/api_test_emitter_table_lifetime");
const ROUNDS = 50;
const PLACES = ["outside", "full", "partial", "leafRun"];
const MODES = {
	deny: { policy: "allow", rules: [{ caller: "guest.**", target: "registrar.**", effect: "deny" }] },
	off: { mode: "off" }
};
const rawSetImmediate = globalThis.setImmediate;

const MATRIX = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["live"]) for (const attribution of ["precise", "fast"]) MATRIX.push({ mode, runtime, attribution });

/**
 * Boot one instance, have its guest read the emitter's table at every place, shut it down, and hand back a weak
 * reference to its api with what the guest's reads answered. Nothing of the instance is kept by the caller.
 * @param {object} settings - Mode, runtime and attribution.
 * @param {object} permissions - The permissions config, without the attribution.
 * @returns {Promise<{ref: WeakRef<object>, reads: Array<*>}>} The reference, and the reads outside a run.
 */
async function oneInstance(settings, permissions) {
	const api = await slothlet({
		base: BASE,
		mode: settings.mode,
		runtime: settings.runtime,
		silent: true,
		permissions: { ...permissions, caller: { attribution: settings.attribution } }
	});
	for (const [folder, file] of [
		["bus", "plain"],
		["bus", "lay"],
		["registrar", "reg"],
		["guest", "probe"]
	])
		await api[folder][file];
	await api.registrar.reg.register();
	let reads;
	for (const place of PLACES) {
		const answer = await withSuppressedSlothletErrorOutput(() => {
			if (place === "outside") return api.guest.probe.readAll();
			if (place === "leafRun") return api.guest.probe.readAllInRun();
			return api.slothlet.context.scope({ context: {}, isolation: place, fn: () => api.guest.probe.readAll() });
		});
		if (place === "outside") reads = answer;
	}
	await api.registrar.reg.unregister();
	await api.slothlet.shutdown();
	return { ref: new WeakRef(api), reads };
}

describe.each(MATRIX)(
	"Permissions > an emitter's listener table keeps no instance that read it (#1761) > $mode / $runtime / $attribution",
	(settings) => {
		it.each(Object.keys(MODES))(
			"50 instances that read a long-lived emitter's table and shut down are all collected: %s",
			async (modeName) => {
				v8.setFlagsFromString("--expose-gc");
				const gc = globalThis.gc ?? vm.runInNewContext("gc");
				const bus = (globalThis.__s1761LifetimeBus = new EventEmitter());
				bus.on("keep", function hostKeep() {});
				const table = bus._events;
				try {
					const refs = [];
					const reads = [];
					for (let round = 0; round < ROUNDS; round++) {
						const one = await oneInstance(settings, MODES[modeName]);
						refs.push(one.ref);
						reads.push(one.reads);
					}
					// Each instance read the registrar's listener (a stand-in under the rule), and the emitter kept one table.
					const each = modeName === "deny" ? { refused: "PERMISSION_DENIED" } : "secret";
					expect(new Set(reads.map((read) => JSON.stringify(read)))).toEqual(new Set([JSON.stringify(Array(2).fill(each))]));
					expect(bus._events).toBe(table);
					for (let round = 0; round < 10 && refs.some((ref) => ref.deref() !== undefined); round++) {
						await new Promise((done) => rawSetImmediate(done));
						gc();
					}
					expect(refs.filter((ref) => ref.deref() !== undefined).length).toBe(0);
				} finally {
					bus.removeAllListeners();
					delete globalThis.__s1761LifetimeBus;
				}
			},
			600000
		);
	}
);
