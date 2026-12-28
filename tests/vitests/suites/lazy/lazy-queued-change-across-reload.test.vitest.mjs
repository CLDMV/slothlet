/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-queued-change-across-reload.test.vitest.mjs
 *	@Date: 2026-12-19T02:39:48-08:00 (1797676788)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T03:07:04-08:00 (1797678424)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A change queued on a lazy node whose load is still going is never lost when a reload that rebuilds that node
 * runs before the load ends: the reload of the node's folder (`mnt.q`), of its mount (`mnt`), and a full reload. Each reload
 * waits for the load in flight, so the change is made on the node first and the reload keeps it, as eager mode keeps a write
 * made on a node before a reload. The change is then seen through the path and through a reference held from before the
 * reload, and the node at the path answers from the file as the reload read it.
 *
 * Fixture (written by the test under `tmp/lazy-queued-change-across-reload`): `mnt/q/w.mjs`, whose first version waits for
 * the test to open a gate while it loads, and whose second version, written before the reload, loads at once.
 * @module tests/vitests/suites/lazy/lazy-queued-change-across-reload
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = TEST_DIRS.API_TEST_LAZY_UNLOADED_WRITE;
const GATE = Symbol.for("slothlet.test.queuedAcrossReload.gate");
const STARTED = Symbol.for("slothlet.test.queuedAcrossReload.started");
const ROOT = path.join(process.cwd(), "tmp", "lazy-queued-change-across-reload");

/**
 * Write `mnt/q/w.mjs`: version `v1` tells the test it started and waits on the gate; any other version loads at once.
 * @param {string} version - What `v()` answers.
 * @returns {void}
 */
function writeFixture(version) {
	const gate =
		version === "v1"
			? `globalThis[Symbol.for("slothlet.test.queuedAcrossReload.started")]?.();\nawait globalThis[Symbol.for("slothlet.test.queuedAcrossReload.gate")];\n`
			: "";
	const file = path.join(ROOT, "mnt", "q", "w.mjs");
	mkdirSync(path.dirname(file), { recursive: true });
	writeFileSync(file, `${gate}export function v() {\n\treturn "${version}";\n}\n`);
}

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a change queued on a node still loading, across a reload that rebuilds it — $runtime",
	({ runtime }) => {
		let api;

		afterEach(async () => {
			delete globalThis[GATE];
			delete globalThis[STARTED];
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		// Each reload re-reads the node's file at its path. A reference held from before a reload of the folder or of the mount
		// follows the node at the path; one held from before a full reload keeps the tree it was taken from, as it does in eager
		// mode, so it reads the file as the load in flight read it.
		it.each([
			["mnt.q", "the folder", (root) => root.slothlet.api.reload("mnt.q"), "v2"],
			["mnt", "the mount", (root) => root.slothlet.api.reload("mnt"), "v2"],
			["full", "everything", (root) => root.slothlet.reload(), "v1"]
		])(
			"is kept on the node, which answers from the file the reload read (reload %s: re-reads %s)",
			async (_kind, _reads, reload, heldVersion) => {
				rmSync(ROOT, { recursive: true, force: true });
				writeFixture("v1");
				let open;
				globalThis[GATE] = new Promise((resolve) => {
					open = resolve;
				});
				api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true, diagnostics: true });
				await api.slothlet.api.add("mnt", path.join(ROOT, "mnt"), { id: "mnt" });
				await api.mnt;
				const held = api.mnt.q;
				// Reading a member of the folder starts its load, which waits on the gate once its file has begun to evaluate.
				const started = new Promise((resolve) => {
					globalThis[STARTED] = resolve;
				});
				void held.w;
				await started;
				// The change queues behind the load in flight.
				held.w.queued = 7;
				writeFixture("v2");
				// The reload waits for the load in flight, so it is started now and awaited once the gate is open.
				const reloaded = reload(api);
				delete globalThis[GATE];
				open();
				await reloaded;
				// A full reload builds the tree again unloaded: the node at the path is awaited before it is read, as any unloaded lazy
				// node is.
				await api.mnt.q.w;
				await held.w;
				// The queued change is on the node, through the path and through the reference held from before the reload.
				expect(api.mnt.q.w.queued).toBe(7);
				expect(held.w.queued).toBe(7);
				// The node at the path answers the file the reload read; the held reference answers as described above.
				expect(await api.mnt.q.w.v()).toBe("v2");
				expect(await held.w.v()).toBe(heldVersion);
			}
		);
	}
);

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});
