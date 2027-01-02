/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-drains-replaced-generations.test.vitest.mjs
 *	@Date: 2026-12-06T22:15:02-08:00 (1796624102)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:09-08:00 (1798825509)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A reload drains the generation it replaced once nothing of it holds on (#1041): a load's record counts
 * the work its generation's code makes — a timer, a listener, a promise, a call — and when a reload replaces the load,
 * the record's count zero drains it: its closures go, and the store the async runtime built for it is released the way
 * the shutdown releases one, so old code that still ran would meet the clear refusal, never a wrong value. A
 * generation with a live holder keeps its store until the holder ends; a generation with nothing held drains at the
 * reload's end; retention over many reloads with nothing held stays flat; and a reload that fails replaces nothing, so
 * it drains nothing.
 *
 * Fixture: `api_tests/api_test_reload_generation_drain` — `base` is quiet, `timer`, `listener` and `deferred` each
 * start one holder at their top level and answer the thing that ends it (`own()`), and `breaks` throws on its second
 * evaluation, so a reload of it fails while its first load passed.
 * @module tests/vitests/suites/lifecycle/reload-drains-replaced-generations
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { generationRecords } from "#handlers/frame-placement";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..", "api_test_reload_generation_drain");

/** A macrotask, so a drain the reload's end or a holder's end scheduled has run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 25));

const configs = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["module", "full"].map((kind) => ({ mode, runtime, kind })))
);

describe.each(configs)("a reload drains the generation it replaced > $mode / $runtime / $kind", ({ mode, runtime, kind }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Load the fixture and touch the modules a reload must have loaded before, so their generations exist.
	 * @returns {Promise<object>} The api.
	 */
	const load = async () => {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true });
		await api.slothlet.api.add("timer", path.join(FIXTURE, "timer"), { id: "timer" });
		await api.slothlet.api.add("listener", path.join(FIXTURE, "listener"), { id: "listener" });
		await api.slothlet.api.add("quiet", path.join(FIXTURE, "quiet"), { id: "quiet" });
		typeof api.timer.hold.own + typeof api.listener.hold.own + typeof api.quiet.hold.noop;
		return api;
	};

	/**
	 * Reload, by module or whole, the way the config names.
	 * @param {string} [moduleID] - The module to reload, or nothing for a full reload.
	 * @returns {Promise<void>} When the reload has run.
	 */
	const reload = async (moduleID) => {
		if (kind === "module") await api.slothlet.api.reload(moduleID);
		else await api.slothlet.reload();
	};

	it("a live timer holds its generation until it is cleared, then the generation drains", async () => {
		await load();
		// The old generation's own closer: a module reload keeps the node's wrapper, so a captured clear would run
		// the new build's. The closer is this generation's own.
		const clearOwn = api.timer.hold.own();
		await reload("timer");
		await settle();
		// The reload replaced the timer's load: its record holds the timer the old top level started, and the
		// generation's store is still its own.
		const holding = generationRecords(api).filter((record) => record.moduleID === "timer");
		expect(holding.length).toBe(2);
		expect(holding.every((record) => record.work >= 1 && record.torn === false)).toBe(true);
		// The old generation's own clear ends its holder: the record's count reaches zero and the generation drains.
		clearOwn();
		await settle();
		const left = generationRecords(api).filter((record) => record.moduleID === "timer");
		expect(left.length).toBe(1);
	}, 20000);

	it("a live listener holds its generation until it is removed, then the generation drains", async () => {
		await load();
		// The old generation's own closer (a module reload keeps the node's wrapper, so a captured remove would run
		// the new build's).
		const removeOwn = api.listener.hold.own();
		await reload("listener");
		await settle();
		const holding = generationRecords(api).filter((record) => record.moduleID === "listener");
		expect(holding.length).toBe(2);
		expect(holding.every((record) => record.work >= 1 && record.torn === false)).toBe(true);
		removeOwn();
		await settle();
		const left = generationRecords(api).filter((record) => record.moduleID === "listener");
		expect(left.length).toBe(1);
	}, 20000);

	it("a settled promise's reaction holds its generation until the work it starts ends", async () => {
		await load();
		await api.slothlet.api.add("deferred", path.join(FIXTURE, "deferred"), { id: "deferred" });
		typeof api.deferred.hold.own + typeof api.deferred.hold.stop;
		const settleOwn = api.deferred.hold.own();
		const stopTimer = api.deferred.hold.stop();
		await reload("deferred");
		await settle();
		// The reload replaced the load: its record holds the promise the old top level made, still pending, with the
		// reaction it carries.
		const holding = generationRecords(api).filter((record) => record.moduleID === "deferred");
		expect(holding.length).toBe(2);
		const old = holding.filter((record) => record.replaced === true);
		expect(old.length).toBe(1);
		expect(old[0].work >= 1 && old[0].torn === false).toBe(true);
		// The old generation's own closer settles the promise: the reaction runs and starts a timer of its own, whose
		// own callback ends it and starts the next — the holder chain a counted holder keeps alive while it runs. The
		// generation holds through all of it, as the async runtime's store does.
		settleOwn();
		await settle();
		const held = generationRecords(api).filter((record) => record.moduleID === "deferred" && record.replaced === true);
		expect(held.length).toBe(1);
		expect(held[0].work >= 1 && held[0].torn === false).toBe(true);
		// The reaction's own closer ends the timer the chain is on: the count reaches zero and the generation drains.
		stopTimer();
		await settle();
		const left = generationRecords(api).filter((record) => record.moduleID === "deferred" && record.replaced === true);
		expect(left.length).toBe(0);
	}, 20000);

	it("the current generation's own holder ending does not drain it", async () => {
		await load();
		await reload("timer");
		await settle();
		// The current generation's own closer, taken after the reload: its holder ending must not drain it — only a
		// replaced generation drains (see [GENERATION_DONE]).
		const clearCurrent = api.timer.hold.own();
		clearCurrent();
		await settle();
		const records = generationRecords(api).filter((record) => record.moduleID === "timer");
		// The replaced generation still holds its own timer; the current one is done but kept.
		expect(records.length).toBe(2);
		const current = records.filter((record) => record.replaced !== true);
		expect(current.length).toBe(1);
		expect(current[0].torn).toBe(false);
	}, 20000);

	it("a generation with nothing held drains at the reload's end", async () => {
		await load();
		await reload("quiet");
		await settle();
		const records = generationRecords(api).filter((record) => record.moduleID === "quiet");
		expect(records.length).toBe(1);
		expect(records[0].torn).toBe(false);
	}, 20000);
});

describe("a reload drains the generation it replaced > retention and failure", () => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("retention over 50 module reloads with nothing held is flat", async () => {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "eager", runtime: "async", silent: true });
		await api.slothlet.api.add("quiet", path.join(FIXTURE, "quiet"), { id: "quiet" });
		typeof api.quiet.hold.noop;
		for (let index = 0; index < 50; index++) await api.slothlet.api.reload("quiet");
		await settle();
		const records = generationRecords(api).filter((record) => record.moduleID === "quiet");
		expect(records.length).toBe(1);
	}, 60000);

	it("retention over 50 full reloads with nothing held is flat", async () => {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "eager", runtime: "async", silent: true });
		typeof api.noop;
		for (let index = 0; index < 50; index++) await api.slothlet.reload();
		await settle();
		const records = generationRecords(api);
		// Every load the full reloads replaced drained: what is left is the current generation's own, one per file.
		const perModule = new Map();
		for (const record of records) perModule.set(record.moduleID, (perModule.get(record.moduleID) ?? 0) + 1);
		expect([...perModule.values()].every((count) => count === 1)).toBe(true);
	}, 60000);

	it("a failed reload drains nothing: the old generation stays current", async () => {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "eager", runtime: "async", silent: true });
		await api.slothlet.api.add("breaks", path.join(FIXTURE, "breaks"), { id: "breaks" });
		typeof api.breaks.which;
		const before = generationRecords(api).filter((record) => record.moduleID !== "breaks");
		await expect(api.slothlet.api.reload("breaks")).rejects.toThrow();
		await settle();
		const after = generationRecords(api).filter((record) => record.moduleID !== "breaks");
		expect(after.length).toBe(before.length);
		expect(after.every((record) => record.torn === false)).toBe(true);
	}, 20000);
});
