/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-unloaded-forwarded-method-deny.test.vitest.mjs
 *	@Date: 2026-12-26T22:02:31-08:00 (1798351351)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T22:02:31-08:00 (1798351351)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny on a method of a class instance holds for the call's forwarded forms while the instance's file
 * has not loaded, as it does in eager mode and once the file has loaded (#2380), and the first call to a method of a
 * value a folder not loaded yet exports is refused by a `:call` deny on the method (#1738).
 *
 * @description
 * Fixture `api_test_1738_2380_lazy_deny`: `alone` (a module whose default export is a class instance), `user` (which
 * calls the denied method plainly, through `.call()`, through `.apply()`, and through the same two on the method the
 * host reads off the api and hands it), `twin` (a module that exports an instance by name) and `writer` (which calls
 * the denied method of it plainly, after storing the node under a key, and inside its own `run.self` view).
 *
 * In lazy mode the first call that loads the folder decides at the call by the path the caller names (#1705) — a
 * plain call to the denied method is refused before the folder has loaded, as eager refuses it. The forwarded forms
 * read the method and call it through `Function.prototype.call` / `Function.prototype.apply`, a chain whose end is no
 * node of its own: the refusal has to be decided by the method's own gate, as the loaded path decides it, once the
 * chain has loaded.
 *
 * @module tests/vitests/suites/permissions/lazy-unloaded-forwarded-method-deny
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_1738_2380_lazy_deny");

/** Denies `user` the method of the instance `alone` exports (#2380). */
const DENY_METHOD = [{ caller: "user.**", target: "alone.klass.m", effect: "deny" }];

/** Denies `writer` the call of the method of the instance `twin` exports (#1738). */
const DENY_WHO_CALL = [{ caller: "writer.**", target: "twin.a.who:call", effect: "deny" }];

/** The refusal a denied call is answered with. */
const REFUSED = { error: "PERMISSION_DENIED" };

/** What an allowed call answers. */
const WARM = { value: "warm" };

/**
 * Run a call, reporting what it gave or the code it was refused with.
 * @param {Function} call - The call.
 * @returns {Promise<{value?: unknown, error?: string}>} The outcome.
 */
async function attempt(call) {
	try {
		return { value: await call() };
	} catch (error) {
		return { error: error?.code ?? error?.name ?? String(error) };
	}
}

const MODES = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MODES.push({ name: `${mode}/${runtime}`, mode, runtime });

describe.each(MODES)("a deny on a class instance's method holds for the forwarded forms > $name", ({ mode, runtime }) => {
	/** The api under test, one per row, so every first call is the one that loads the folder. */
	let api;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Open an instance with the deny on the method, nothing loaded from the host.
	 * @returns {Promise<object>} The composed api.
	 */
	async function open() {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY_METHOD }
		});
		return api;
	}

	it("refuses the plain call before the folder has loaded and once it has", async () => {
		await open();
		expect(await attempt(() => api.user.plainSync())).toEqual(REFUSED);
		expect(await attempt(() => api.user.warm())).toEqual(WARM);
		expect(await attempt(() => api.user.plainSync())).toEqual(REFUSED);
	});

	it("refuses a call forwarded through .call() before the folder has loaded", async () => {
		await open();
		expect(await attempt(() => api.user.callSync())).toEqual(REFUSED);
		expect(await attempt(() => api.user.callSync())).toEqual(REFUSED);
	});

	it("refuses a call forwarded through .apply() before the folder has loaded", async () => {
		await open();
		expect(await attempt(() => api.user.applySync())).toEqual(REFUSED);
		expect(await attempt(() => api.user.applySync())).toEqual(REFUSED);
	});

	it("refuses the forwarded forms once the folder has loaded", async () => {
		await open();
		expect(await attempt(() => api.user.warm())).toEqual(WARM);
		expect(await attempt(() => api.user.callSync())).toEqual(REFUSED);
		expect(await attempt(() => api.user.applySync())).toEqual(REFUSED);
	});

	it("refuses the method the host handed over, called through .call() and .apply()", async () => {
		await open();
		const handed = api.alone.klass.m;
		expect(await attempt(() => api.user.handedCall(handed))).toEqual(REFUSED);
		expect(await attempt(() => api.user.handedApply(handed))).toEqual(REFUSED);
		expect(await attempt(() => api.user.handedCall(api.alone.klass.m))).toEqual(REFUSED);
	});
});

describe.each(MODES)("a :call deny on a method of a value a folder exports > $name", ({ mode, runtime }) => {
	/** The api under test, one per row, so every first call is the one that loads the folder. */
	let api;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Open an instance with the `:call` deny on the method, nothing loaded from the host.
	 * @returns {Promise<object>} The composed api.
	 */
	async function open() {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY_WHO_CALL }
		});
		return api;
	}

	it("refuses the first plain call", async () => {
		await open();
		expect(await attempt(() => api.writer.sync())).toEqual(REFUSED);
		expect(await attempt(() => api.writer.sync())).toEqual(REFUSED);
	});

	it("refuses the call made after the node is stored under a key", async () => {
		await open();
		expect(await attempt(() => api.writer.stored())).toEqual(REFUSED);
	});

	it("refuses the call made inside the module's own run.self view", async () => {
		await open();
		expect(await attempt(() => api.writer.runSelf())).toEqual(REFUSED);
	});
});

/** The forwarded forms that go on after `.call` / `.apply`, and what each answers: as plain JavaScript, or refused. */
const CHAINED = [
	{ form: ".apply.call()", leaf: "applyThroughCall", open: "args:x,y", denied: { value: "args:x,y" } },
	{ form: ".call.call()", leaf: "callThroughCall", open: "k", denied: REFUSED },
	{ form: ".call.apply()", leaf: "callThroughApply", open: "args:x", denied: { value: "args:x" } },
	{ form: ".call.bind()", leaf: "callThroughBind", open: "k", denied: REFUSED },
	{ form: ".bind()", leaf: "bound", open: "k", denied: REFUSED }
];

describe.each(MODES)("a chain that goes on after .call / .apply runs what it names > $name", ({ mode, runtime }) => {
	/** The api under test, one per row, so every first call is the one that loads the folder. */
	let api;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
	});

	it.each(CHAINED)("$form with permissions off", async ({ leaf, open }) => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
		expect(await attempt(() => api.user[leaf]())).toEqual({ value: open });
		expect(await attempt(() => api.user[leaf]())).toEqual({ value: open });
	});

	it.each(CHAINED)("$form under a deny on one method", async ({ leaf, denied }) => {
		api = await slothlet({
			base: FIXTURE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: DENY_METHOD }
		});
		expect(await attempt(() => api.user[leaf]())).toEqual(denied);
		expect(await attempt(() => api.user[leaf]())).toEqual(denied);
	});
});
