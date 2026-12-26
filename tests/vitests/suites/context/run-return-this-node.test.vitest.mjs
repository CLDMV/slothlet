/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-return-this-node.test.vitest.mjs
 *	@Date: 2026-12-22T15:01:05-08:00 (1797980465)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T16:07:21-08:00 (1797984441)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A method of a class-instance default that returns `this` answers its node across runs (#1752).
 *
 * @description
 * `api.alone.self() === api.alone` held before any `context.run`, and with the permission system on it stopped holding
 * once a run had started — inside the run and after it ended, on both runtimes. The handback of the instance its own
 * code returned as its receiver is answered by the instance's echo, whose run gate let any open run's window take the
 * answer away from a call the host made, though the host reads the node as it does outside a run; the window outlives
 * the run's work, so the answer stayed gone after the run ended. The echo now answers a call through the host's plain
 * `api` as it would with no run open; a call through a run's own view (`run.self()`) still answers that view as its
 * run does, with an earlier host call or without one, through nested runs' views, after an await inside the run, for
 * a member reached deeper (`view.alone.child.self()`, `view.deep.inner.self()`), and for a view kept and called after
 * its run ended, with and without another run open. Concurrent runs' views answer themselves too, except with the
 * async runtime and permissions on, where two open runs refuse the read after an await (#2207, filed for it).
 *
 * Rows hold the identity in every phase (before a run, inside `context.run`, after it ends, after a second run) for
 * the method returning `this`, the async one, and the method returning the captured instance reference; the plain twin
 * (a non-class object's method returning `this`) never took the echo's path and answers its node everywhere. With the
 * permission system off, disabled or absent (none) a method's result is handed as the call's (#597, #625, #328) — the
 * node only for the plain twin — and the rows pin that runs change none of that. A module reading through `self`
 * answers its own node outside a run and inside one. Eager and lazy mode, async and live runtime, with no config
 * (none), off, disabled and on.
 * @module tests/vitests/suites/context/run-return-this-node
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_1752_return_this");

const MATRIX = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of [null, { mode: "off" }, { mode: "disabled" }, { policy: "allow" }])
			MATRIX.push({ mode, runtime, permissions, permissionsName: permissions === null ? "none" : (permissions.mode ?? "on") });

/**
 * Boot the fixture under the matrix's settings.
 * @param {object} settings - Mode, runtime and permissions.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime, permissions }) {
	const api = await slothlet({
		base: FIXTURE,
		mode,
		runtime,
		silent: true,
		...(permissions ? { permissions } : {})
	});
	await api.alone;
	return api;
}

describe.each(MATRIX)(
	"a method returning this answers its node across runs > $mode / $runtime / permissions $permissionsName",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = undefined;
		});

		// The node the identity is held against: with the permission system on the instance's handback answers the node in
		// every phase; with no config (none), off or disabled a method's result is handed as the call's (#597, #625,
		// #328), so the class instance's methods do not answer the node, and the plain twin does.
		const answers = settings.permissions?.policy === "allow";

		it("the host's read answers the node before any run", async () => {
			api = await boot(settings);
			expect(api.alone.self() === api.alone).toBe(answers);
			expect(api.alone.captured() === api.alone).toBe(answers);
			expect((await api.alone.selfAsync()) === api.alone).toBe(answers);
			expect(api.plain.self() === api.plain).toBe(true);
		});

		it("the host's read answers the node inside a run", async () => {
			api = await boot(settings);
			await api.slothlet.context.run({}, async () => {
				expect(api.alone.self() === api.alone).toBe(answers);
				expect(api.alone.captured() === api.alone).toBe(answers);
				expect((await api.alone.selfAsync()) === api.alone).toBe(answers);
				expect(api.plain.self() === api.plain).toBe(true);
			});
		});

		it("the host's read answers the node after the run ends", async () => {
			api = await boot(settings);
			await api.slothlet.context.run({}, () => api.alone.self());
			expect(api.alone.self() === api.alone).toBe(answers);
			expect(api.alone.captured() === api.alone).toBe(answers);
			expect((await api.alone.selfAsync()) === api.alone).toBe(answers);
			expect(api.plain.self() === api.plain).toBe(true);
		});

		it("the host's read answers the node after a second run", async () => {
			api = await boot(settings);
			await api.slothlet.context.run({}, () => api.alone.self());
			await api.slothlet.context.run({}, () => api.alone.self());
			expect(api.alone.self() === api.alone).toBe(answers);
			expect(api.alone.captured() === api.alone).toBe(answers);
			expect((await api.alone.selfAsync()) === api.alone).toBe(answers);
			expect(api.plain.self() === api.plain).toBe(true);
		});

		it("a module's own read answers its node outside a run", async () => {
			api = await boot(settings);
			expect(await api.reader.identity()).toEqual({ alone: true, captured: true, plain: true });
		});

		it("a module's own read answers its node inside a run", async () => {
			api = await boot(settings);
			await api.slothlet.context.run({}, async () => {
				// `captured` is left out: inside a run a method returning the instance it captured does not answer the
				// module's node on any tree yet (#2201, filed for it); `self()` and the plain twin do.
				expect(await api.reader.identity()).toMatchObject({ alone: true, plain: true });
			});
		});

		it("the run's view answers itself with no earlier host call", async () => {
			api = await boot(settings);
			await api.slothlet.context.run.self({}, async (view) => {
				expect(view.alone.self() === view.alone).toBe(true);
				expect((await view.alone.selfAsync()) === view.alone).toBe(true);
			});
		});

		it("the run's view answers itself after an earlier host call", async () => {
			api = await boot(settings);
			api.alone.self();
			await api.slothlet.context.run.self({}, async (view) => {
				expect(view.alone.self() === view.alone).toBe(true);
				expect((await view.alone.selfAsync()) === view.alone).toBe(true);
			});
		});

		it("the run's view answers itself after an await inside the run", async () => {
			api = await boot(settings);
			api.alone.self();
			await api.slothlet.context.run.self({}, async (view) => {
				await view.alone.selfAsync();
				expect(view.alone.self() === view.alone).toBe(true);
				expect((await view.alone.selfAsync()) === view.alone).toBe(true);
			});
		});

		it("the run's views of nested runs answer themselves", async () => {
			api = await boot(settings);
			api.alone.self();
			await api.slothlet.context.run.self({}, (outer) =>
				api.slothlet.context.run.self({}, (inner) => {
					expect(inner.alone.self() === inner.alone).toBe(true);
					expect(outer.alone.self() === outer.alone).toBe(true);
				})
			);
		});

		it("the run's view answers a member reached deeper as its own view", async () => {
			api = await boot(settings);
			await api.slothlet.context.run.self({}, (view) => {
				expect(view.alone.child.self() === view.alone.child).toBe(true);
				expect(view.deep.inner.self() === view.deep.inner).toBe(true);
			});
		});

		it("a view kept after its run answers itself with no run open", async () => {
			api = await boot(settings);
			let view;
			await api.slothlet.context.run.self({}, (kept) => {
				view = kept;
			});
			expect(view.alone.self() === view.alone).toBe(true);
			expect(view.deep.inner.self() === view.deep.inner).toBe(true);
		});

		it("a view kept after its run answers itself with another run open", async () => {
			api = await boot(settings);
			let view;
			await api.slothlet.context.run.self({}, (kept) => {
				view = kept;
			});
			await api.slothlet.context.run({}, () => {
				expect(view.alone.self() === view.alone).toBe(true);
				expect(view.deep.inner.self() === view.deep.inner).toBe(true);
			});
		});

		// Two `run.self` views open at once with the async runtime and permissions on refuse the read after an await
		// (#2207, filed for it), so the row runs for every other config.
		it.skipIf(settings.runtime === "async" && settings.permissions?.policy === "allow")(
			"the run's views answer themselves across concurrent runs",
			async () => {
				api = await boot(settings);
				let release;
				const gate = new Promise((resolveGate) => {
					release = resolveGate;
				});
				await Promise.all([
					api.slothlet.context.run.self({}, async (first) => {
						await gate;
						expect(first.alone.self() === first.alone).toBe(true);
					}),
					api.slothlet.context.run.self({}, async (second) => {
						expect(second.alone.self() === second.alone).toBe(true);
						release();
					})
				]);
			}
		);
	}
);
