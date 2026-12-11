/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-queued-change-judgments.test.vitest.mjs
 *	@Date: 2026-12-10T15:47:51-08:00 (1796946471)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T16:00:55-08:00 (1796947255)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A queued change's judgments hold at queue time, with permissions on (#1256 round 7).
 *
 * @description
 * A full-isolation run's view queues changes on `holder.deep`, which has not loaded. A write or a definition the
 * write rules deny to the calling module is refused when it is queued — nothing joins the queue, so the run's view
 * does not read it while the run is open, and the instance holds nothing once the node has loaded, whatever the
 * load timing. A write to a member the reader's own queue leaves read-only is refused the same way, before the
 * load as after it, and the member stays exactly as it was defined. The change the run keeps replays as the
 * framework's own operation, so none of these judgments is skipped by that (#1256 round 7).
 *
 * Fixture: `api_tests/api_test_lazy_unloaded_write` (`holder/deep` is the unloaded node; `writer/defs.mjs` writes
 * and defines on it through `self`).
 *
 * @module tests/vitests/suites/run/run-queued-change-judgments
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_lazy_unloaded_write");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a queued change's judgments hold at queue time ($mode, $runtime)", ({ runtime }) => {
	/** @type {object|null} The instance under test. */
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with the holder and the writer mounted, the write rules denying the writer the holder's
	 * deep subtree.
	 * @param {"eager"|"lazy"} instanceMode - The instance's mode.
	 * @returns {Promise<object>} The api.
	 */
	async function load(instanceMode) {
		api = await slothlet({
			base: path.join(FIXTURE, "base"),
			mode: instanceMode,
			runtime,
			silent: true,
			scope: { isolation: "full" },
			permissions: { mode: "on", rules: [{ caller: "writer.**", target: "holder.deep.**", effect: "deny" }] }
		});
		await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
		await api.slothlet.api.add("writer", path.join(FIXTURE, "writer"), { id: "writer" });
		return api;
	}

	it("refuses a write the write rules deny, at queue time", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inside = await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra", path.resolve("api_tests/api_test_run_write_copies_extra/api"), { id: "extra" });
				const writer = await view.writer;
				const made = writer.writeDeep("rr", 1);
				// Nothing joined the queue: the run's view reads the member as one that is not there.
				const readWhileOpen = view.holder.deep.rr;
				// The run's node loads while the run is open; the replay is the framework's own operation and
				// the refusal stood at queue time, so nothing lands then either.
				await new Promise((resolve) => setTimeout(resolve, 0));
				return { made, readWhileOpen, readAfterLoad: view.holder.deep.rr };
			});
			const deep = await api.holder.deep;
			reports[mode] = { inside, after: "rr" in deep };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager).toMatchObject({
			inside: { made: "PERMISSION_DENIED", readWhileOpen: undefined, readAfterLoad: undefined },
			after: false
		});
	});

	it("refuses a definition the write rules deny, at queue time", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inside = await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra", path.resolve("api_tests/api_test_run_write_copies_extra/api"), { id: "extra" });
				const writer = await view.writer;
				const made = writer.defineDeep("rr", { value: 1, writable: true, enumerable: true, configurable: true });
				const readWhileOpen = view.holder.deep.rr;
				await new Promise((resolve) => setTimeout(resolve, 0));
				return { made, readWhileOpen, readAfterLoad: view.holder.deep.rr };
			});
			const deep = await api.holder.deep;
			reports[mode] = { inside, after: "rr" in deep };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager).toMatchObject({
			inside: { made: "PERMISSION_DENIED", readWhileOpen: undefined, readAfterLoad: undefined },
			after: false
		});
	});

	it("refuses a write to a member the reader's queue leaves read-only, at queue time", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inside = await api.slothlet.context.run.self({}, async (view) => {
				await view.slothlet.api.add("extra", path.resolve("api_tests/api_test_run_write_copies_extra/api"), { id: "extra" });
				const defined = (() => {
					try {
						Object.defineProperty(view.holder.deep, "ro", { value: 1, writable: false, enumerable: true, configurable: true });
						return "done";
					} catch (error) {
						return error?.code ?? error?.name ?? String(error);
					}
				})();
				// Strict mode: the refusal is a TypeError, judged from the queue's member at queue time.
				const written = (() => {
					"use strict";
					try {
						view.holder.deep.ro = 3;
						return "done";
					} catch (error) {
						return error?.name ?? String(error);
					}
				})();
				const readWhileOpen = view.holder.deep.ro;
				// The run's node loads and the queue replays as the framework's own operation: the member is
				// still read-only there, and a write to it is refused by the node as it was by the queue.
				await new Promise((resolve) => setTimeout(resolve, 0));
				const writtenAfterLoad = (() => {
					"use strict";
					try {
						view.holder.deep.ro = 4;
						return "done";
					} catch (error) {
						return error?.name ?? String(error);
					}
				})();
				const descriptor = Reflect.getOwnPropertyDescriptor(view.holder.deep, "ro") ?? null;
				return {
					defined,
					written,
					readWhileOpen,
					writtenAfterLoad,
					readable: descriptor !== null && descriptor.value === 1 && descriptor.writable === false
				};
			});
			const deep = await api.holder.deep;
			// The definition the run's view made stays in the run (see run-host-queued-change-own-tree); the
			// refused write changed nothing anywhere.
			reports[mode] = { inside, after: "ro" in deep };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager).toMatchObject({
			inside: { defined: "done", written: "TypeError", readWhileOpen: 1, writtenAfterLoad: "TypeError", readable: true },
			after: false
		});
	});
});
