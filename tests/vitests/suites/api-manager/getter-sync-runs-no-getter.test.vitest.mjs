/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/getter-sync-runs-no-getter.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:51:40-08:00 (1797814300)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Composing a second module onto a mount that holds accessors runs no getter of the mount (#1469): the
 * second add reads the members it composes with by descriptor, and so does the full reload that replays the add, in
 * every collision mode. A throwing getter fails nothing, and a getter that reads `this.val` fails neither the reload
 * nor the host write after it.
 * @module tests/vitests/suites/api-manager/getter-sync-runs-no-getter
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_sync_counts");
const state = () => globalThis[Symbol.for("slothlet.test.syncCounts")];

/** The collision modes the add runs under. */
const MODES = ["merge", "skip", "warn", "replace", "error"];

describe.each(getMatrixConfigs({}))("composing onto a mount with accessors > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
		state().runs = {};
		state().throwing = {};
	});

	/**
	 * Load the fixture, add the getters' mount, then the plain mount under the mode given.
	 * @param {string} mode - The collision mode of the second add.
	 * @returns {Promise<{second: *, reload: *}>} What the second add answered, and what the reload answered.
	 */
	async function compose(mode) {
		api = await slothlet({
			...config,
			base: path.join(FIXTURE, "base"),
			silent: true,
			api: { collision: { mode: { initial: mode, api: mode }, override: true } }
		});
		await api.slothlet.api.add("m", path.join(FIXTURE, "m"), { id: "m" });
		let second;
		try {
			await api.slothlet.api.add("m", path.join(FIXTURE, "m2"), { id: "m2" });
			second = "added";
		} catch (error) {
			second = error?.code ?? String(error);
		}
		let reload;
		try {
			await api.slothlet.reload();
			reload = "reloaded";
		} catch (error) {
			reload = error?.code ?? String(error);
		}
		return { second, reload };
	}

	it.each(MODES)("%s: the second add and the reload that replays it run no getter", async (mode) => {
		const { second } = await compose(mode);
		if (mode === "error") expect(second).toBe("API_PATH_INVALID");
		else expect(second).toBe("added");
		expect(state().runs).toEqual({});
	});

	it.each(MODES)("%s: a throwing getter fails neither the second add nor the reload", async (mode) => {
		state().throwing.boom = true;
		const { second, reload } = await compose(mode);
		if (mode === "error") expect(second).toBe("API_PATH_INVALID");
		else expect(second).toBe("added");
		expect(reload).toBe("reloaded");
		expect(state().runs).toEqual({});
	});

	it.each(MODES)("%s: a getter reading this.val fails neither the reload nor the host write after it", async (mode) => {
		const { reload } = await compose(mode);
		expect(reload).toBe("reloaded");
		// In replace mode the mount holds the plain module's content after the second add and the reload that replays
		// it, so the getters' own counter is not on it; the shared state says whether any getter ran either way.
		if (mode !== "replace") expect(api.m.count("thisval")).toBe(0);
		expect(state().runs).toEqual({});
		let written = "written";
		try {
			api.m.d = { s: "written" };
		} catch (error) {
			written = error?.code ?? String(error);
		}
		expect(written).toBe("written");
	});
});
