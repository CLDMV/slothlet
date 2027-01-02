/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/listener-cleanup/third-party-cleanup.test.vitest.mjs
 *	@Date: 2026-01-12T23:44:38-08:00 (1768290278)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:17-08:00 (1798825517)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Test cleanup of EventEmitters created within slothlet API files.
 * @module third-party-cleanup.test.vitest
 *
 * @description
 * Tests that EventEmitters created within slothlet API files are tracked, and
 * released when the last slothlet instance shuts down (#605): each listener
 * slothlet wrapped is swapped back for the function the code registered, and
 * none is removed. This includes:
 * - Native Node.js EventEmitters
 * - Third-party file watchers (chokidar)
 *
 * Key principle: Slothlet tracks EventEmitters created WITHIN slothlet API context,
 * native or third-party, and at shutdown leaves them holding exactly what their
 * code registered. The emitters can outlive slothlet (undici's keep-alive sockets),
 * so their listeners are never stripped.
 */

import { describe, test, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

/**
 * Count the listeners on `emitter` for `events` that are still slothlet wrappers. A slothlet wrapper,
 * `on` or `once`, carries `____slothletOriginal`; the plain one-shot wrapper that replaces a `once` wrapper at
 * shutdown does not.
 * @param {import("node:events").EventEmitter} emitter - Emitter.
 * @param {string[]} events - Event names.
 * @returns {number} Wrapped listeners still attached.
 */
const wrappedListeners = (emitter, events) =>
	events.reduce((sum, event) => sum + emitter.rawListeners(event).filter((fn) => fn.____slothletOriginal !== undefined).length, 0);

const POOL_EVENTS = ["connect", "query", "error", "disconnect"];
const WATCHER_EVENTS = ["add", "change", "unlink", "error", "ready"];

describe.each(getMatrixConfigs({}))("Third-Party Listener Cleanup - $name", ({ config }) => {
	let api;
	// The chokidar watcher a test obtained. Shutdown only unwraps its listeners (what these tests
	// assert); the watcher's file-system handles are closed here so none outlive the test.
	let openWatcher = null;

	afterEach(async () => {
		api = await shutdownTestApi(api);
		if (openWatcher) await openWatcher.close();
		openWatcher = null;
	});

	test("Native EventEmitters created in API files keep their listeners, unwrapped, after shutdown", async () => {
		api = await slothlet({
			...config,
			base: TEST_DIRS.API_TEST
		});

		// Materialize if lazy
		if (config.mode === "lazy") {
			await api.database.pool.createConnections(0);
		}

		// Create EventEmitters within API context
		const createResult = await api.database.pool.createConnections(5);
		expect(createResult.count).toBe(5);
		expect(createResult.totalListeners).toBe(20); // 5 emitters × 4 events

		// Verify listeners exist
		const beforeStats = await api.database.pool.getStats();
		expect(beforeStats.emitterCount).toBe(5);
		expect(beforeStats.totalListeners).toBe(20);

		// Get emitters for direct verification
		const emitters = await api.database.pool.getEmitters();
		expect(emitters).toHaveLength(5);

		const totalListenersBefore = emitters.reduce(
			(sum, e) => sum + e.listenerCount("connect") + e.listenerCount("query") + e.listenerCount("error") + e.listenerCount("disconnect"),
			0
		);
		expect(totalListenersBefore).toBe(20);

		// Shutdown slothlet - releases the tracked EventEmitters
		await api.shutdown();

		// Every listener is still attached, as the function the module registered
		const totalListenersAfter = emitters.reduce(
			(sum, e) => sum + e.listenerCount("connect") + e.listenerCount("query") + e.listenerCount("error") + e.listenerCount("disconnect"),
			0
		);
		expect(totalListenersAfter).toBe(totalListenersBefore);
		expect(emitters.reduce((sum, e) => sum + wrappedListeners(e, POOL_EVENTS), 0)).toBe(0);
	}, 240000);

	test("Third-party EventEmitters (chokidar) created in API files keep their listeners, unwrapped, after shutdown", async () => {
		api = await slothlet({
			...config,
			base: TEST_DIRS.API_TEST
		});

		// Materialize if lazy
		if (config.mode === "lazy") {
			await api.events.watcher.init();
		}

		// Initialize file watcher (creates EventEmitter within API context)
		const initResult = await api.events.watcher.init();
		expect(initResult.created).toBe(true);
		expect(initResult.listenerCount).toBe(5); // 5 event types

		// Verify listeners exist
		const listenersBefore = await api.events.watcher.getListenerCount();
		expect(listenersBefore).toBe(5);

		// Get instance for direct verification
		const watcher = await api.events.watcher.getInstance();
		openWatcher = watcher;
		expect(watcher).toBeTruthy();

		const directCountBefore =
			watcher.listenerCount("add") +
			watcher.listenerCount("change") +
			watcher.listenerCount("unlink") +
			watcher.listenerCount("error") +
			watcher.listenerCount("ready");
		expect(directCountBefore).toBe(5);

		// Shutdown slothlet - releases the tracked EventEmitters
		await api.shutdown();

		// Every listener is still attached, as the function the module registered
		const directCountAfter =
			watcher.listenerCount("add") +
			watcher.listenerCount("change") +
			watcher.listenerCount("unlink") +
			watcher.listenerCount("error") +
			watcher.listenerCount("ready");
		expect(directCountAfter).toBe(directCountBefore);
		expect(wrappedListeners(watcher, WATCHER_EVENTS)).toBe(0);
	}, 240000);

	test("Both native and third-party EventEmitters keep their listeners, unwrapped, after shutdown", async () => {
		api = await slothlet({
			...config,
			base: TEST_DIRS.API_TEST
		});

		// Materialize all if lazy
		if (config.mode === "lazy") {
			await api.database.pool.createConnections(0);
			await api.events.watcher.init();
		}

		// Create both types of EventEmitters
		await api.database.pool.createConnections(3);
		await api.events.watcher.init();

		// Get instances for verification
		const poolEmitters = await api.database.pool.getEmitters();
		const watcher = await api.events.watcher.getInstance();
		openWatcher = watcher;

		// Count listeners before shutdown
		const poolBefore = poolEmitters.reduce(
			(sum, e) => sum + e.listenerCount("connect") + e.listenerCount("query") + e.listenerCount("error") + e.listenerCount("disconnect"),
			0
		);
		const watcherBefore =
			watcher.listenerCount("add") +
			watcher.listenerCount("change") +
			watcher.listenerCount("unlink") +
			watcher.listenerCount("error") +
			watcher.listenerCount("ready");

		expect(poolBefore).toBe(12); // 3 emitters × 4 events
		expect(watcherBefore).toBe(5);

		// Shutdown slothlet - releases ALL tracked EventEmitters
		await api.shutdown();

		// Both types keep every listener, as the functions the modules registered
		const poolAfter = poolEmitters.reduce(
			(sum, e) => sum + e.listenerCount("connect") + e.listenerCount("query") + e.listenerCount("error") + e.listenerCount("disconnect"),
			0
		);
		const watcherAfter =
			watcher.listenerCount("add") +
			watcher.listenerCount("change") +
			watcher.listenerCount("unlink") +
			watcher.listenerCount("error") +
			watcher.listenerCount("ready");

		expect(poolAfter).toBe(poolBefore);
		expect(watcherAfter).toBe(watcherBefore);
		expect(poolEmitters.reduce((sum, e) => sum + wrappedListeners(e, POOL_EVENTS), 0)).toBe(0);
		expect(wrappedListeners(watcher, WATCHER_EVENTS)).toBe(0);
	}, 240000);
});
