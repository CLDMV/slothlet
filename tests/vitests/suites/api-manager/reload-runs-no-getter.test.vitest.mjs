/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/reload-runs-no-getter.test.vitest.mjs
 *	@Date: 2026-12-20T02:44:44-08:00 (1797763484)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:26-08:00 (1797784766)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload runs no getter of the module it reloads (#1469): a full reload of a folder mount whose
 * same-named file holds accessors beside a sibling file, and a reload of the mount by id, which rebuilds a sibling file
 * whose default export holds accessors. The getters run as often as before, answer the module's current state after,
 * a throwing getter leaves the reload whole, and a deny on what they answer holds after it.
 * @module tests/vitests/suites/api-manager/reload-runs-no-getter
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_reload_accessors");

/** The record the fixture's modules share (see the fixture's `lib/state.mjs`). */
const state = () => globalThis[Symbol.for("slothlet.test.reloadAccessors")];

/**
 * Load the base, `rs` and `user`, with the shared record back on its first objects.
 * @param {object} config - The matrix configuration.
 * @param {object} [permissions={}] - The permission settings.
 * @returns {Promise<object>} The composed api.
 */
async function load(config, permissions = {}) {
	const shared = state();
	if (shared) {
		shared.throwing = false;
		shared.cur = { s: "value" };
		shared.gcur = { s: "value" };
	}
	const api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true, permissions });
	await api.slothlet.api.add("rs", path.join(FIXTURE, "rs"), { id: "rs" });
	await api.slothlet.api.add("user", path.join(FIXTURE, "user"), { id: "user" });
	return api;
}

/** The two reloads: the whole instance, and the mount by its id. */
const RELOADS = [
	["a full reload", (api) => api.slothlet.reload()],
	["a reload of the mount by id", (api) => api.slothlet.api.reload("rs")]
];

/** Whether the rows read the getters before the reload. */
const READS = [
	["after a read", true],
	["with no read before it", false]
];

const ALLOWED = { cur: { value: "value" }, gcur: { value: "value" }, sib: { value: "sib" } };

describe.each(getMatrixConfigs({}))("reload runs no getter > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		const shared = state();
		if (shared) shared.throwing = false;
		if (api) await api.shutdown();
		api = null;
	});

	for (const [reloadLabel, reload] of RELOADS) {
		for (const [readLabel, readFirst] of READS) {
			it(`${reloadLabel} ${readLabel} runs no getter`, async () => {
				api = await load(config);
				if (readFirst) expect(await api.user.readCurrent()).toEqual(ALLOWED);
				state().calls = 0;
				await reload(api);
				expect(state().calls).toBe(0);
			});

			it(`${reloadLabel} ${readLabel} leaves the getters answering the module's current state`, async () => {
				api = await load(config);
				if (readFirst) expect(await api.user.readCurrent()).toEqual(ALLOWED);
				state().cur = { s: "next" };
				state().gcur = { s: "next" };
				await reload(api);
				expect(await api.user.readCurrent()).toEqual({ cur: { value: "next" }, gcur: { value: "next" }, sib: { value: "sib" } });
				state().cur = { s: "after" };
				state().gcur = { s: "after" };
				expect(await api.user.readCurrent()).toEqual({ cur: { value: "after" }, gcur: { value: "after" }, sib: { value: "sib" } });
			});

			it(`${reloadLabel} ${readLabel} completes while the getters throw`, async () => {
				api = await load(config);
				if (readFirst) expect(await api.user.readCurrent()).toEqual(ALLOWED);
				state().throwing = true;
				await reload(api);
				// The getters that do not throw answer as before, which also loads a lazy mount's files.
				expect(await api.user.readCurrent()).toEqual(ALLOWED);
				let thrown = null;
				try {
					void api.rs.bad;
				} catch (error) {
					thrown = error;
				}
				expect(thrown).toBe(state().failure);
				thrown = null;
				try {
					void api.rs.gx.gbad;
				} catch (error) {
					thrown = error;
				}
				expect(thrown).toBe(state().failure);
				state().throwing = false;
				expect(api.rs.bad.s).toBe("fine");
				expect(api.rs.gx.gbad.s).toBe("fine");
			});

			it(`${reloadLabel} ${readLabel} keeps a deny on what the getters answer`, async () => {
				api = await load(config, {
					mode: "on",
					policy: "allow",
					rules: [
						{ caller: "user.**", target: "rs.cur.**", effect: "deny" },
						{ caller: "user.**", target: "rs.gx.gcur.**", effect: "deny" }
					]
				});
				const denied = { cur: { error: "PERMISSION_DENIED" }, gcur: { error: "PERMISSION_DENIED" }, sib: { value: "sib" } };
				if (readFirst) expect(await api.user.readCurrent()).toEqual(denied);
				await reload(api);
				expect(await api.user.readCurrent()).toEqual(denied);
			});
		}
	}
});
