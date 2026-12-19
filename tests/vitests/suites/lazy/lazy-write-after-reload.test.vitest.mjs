/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-write-after-reload.test.vitest.mjs
 *	@Date: 2026-11-03T08:06:32-08:00 (1793721992)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T03:07:07-08:00 (1797678427)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A change queued through a stand-in of a lazy node whose load is still going is applied when that load
 * ends, whichever reload came between (#1486): the setter it runs writes through a stand-in for a member that refuses
 * the write, and awaiting that stand-in rejects with `LAZY_WRITE_REFUSED`, as it does with no reload at all. The reload
 * is the mount's own path (`relay.b`, a sibling of the node loading), the mount (`relay`), and the base (`.`). A reference
 * held to a node that is loading while the folder that holds it reloads follows the node the reload built: after its
 * queued change replays, and after its load fails.
 *
 * Fixture `api_tests/api_test_lazy_unloaded_write`: the `relay` folder, whose `a/w.mjs` waits for the test to open a
 * gate while it loads and holds an object with a setter that writes `g` on the node the test hands over. The held-reference
 * rows write their own fixture under `tmp/lazy-write-after-reload`.
 * @module tests/vitests/suites/lazy/lazy-write-after-reload
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE = TEST_DIRS.API_TEST_LAZY_UNLOADED_WRITE;
const RELAY = Symbol.for("slothlet.test.i653.relay");
const GATE = Symbol.for("slothlet.test.i653.relayGate");
const HELD_GATE = Symbol.for("slothlet.test.i1486.heldGate");
const HELD_STARTED = Symbol.for("slothlet.test.i1486.heldStarted");
const HELD_ROOT = path.join(process.cwd(), "tmp", "lazy-write-after-reload");

/**
 * Write the held-reference fixture: `mnt/q/w.mjs` and `mnt/r/deep/w.mjs` wait for the test to open their gate while they
 * load (version `v1`), then answer a version; `mnt/r/plain.mjs` loads at once.
 * @param {string} version - What `v()` answers.
 * @param {boolean} [fail=false] - Whether the gated file throws once the gate opens.
 * @returns {void}
 */
function writeHeld(version, fail = false) {
	const gate =
		version === "v1"
			? `globalThis[Symbol.for("slothlet.test.i1486.heldStarted")]?.();\nawait globalThis[Symbol.for("slothlet.test.i1486.heldGate")];\n${fail ? 'throw new Error("held file fails");\n' : ""}`
			: "";
	const gated = `${gate}export function v() {\n\treturn "${version}";\n}\n`;
	for (const file of [path.join(HELD_ROOT, "mnt", "q", "w.mjs"), path.join(HELD_ROOT, "mnt", "r", "deep", "w.mjs")]) {
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, gated);
	}
	writeFileSync(path.join(HELD_ROOT, "mnt", "r", "plain.mjs"), "export function plain() {\n\treturn 1;\n}\n");
}

/**
 * Report what awaiting a value gives: `"ok"` or the code it rejected with.
 * @param {*} value - What to await.
 * @returns {Promise<string>} The outcome.
 */
async function settled(value) {
	try {
		await value;
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Start a load that waits on its gate and wait until its file has been read, so a rewrite after it can only reach a reload.
 * @param {function(): *} trigger - What starts the load.
 * @returns {Promise<void>} Resolves once the gated file has started to evaluate.
 */
async function startGatedLoad(trigger) {
	const started = new Promise((resolve) => {
		globalThis[HELD_STARTED] = resolve;
	});
	trigger();
	await started;
	delete globalThis[HELD_STARTED];
}

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"a change queued on a node still loading, across a reload (#1486) — $runtime",
	({ runtime }) => {
		let api;

		afterEach(async () => {
			delete globalThis[HELD_GATE];
			delete globalThis[HELD_STARTED];
			delete globalThis[RELAY];
			delete globalThis[GATE];
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		it.each([
			["relay.b", false],
			[".", true],
			[null, false]
		])("is applied when the load ends, and refused as it is with no reload (reload %s)", async (reloadPath, waitsForLoad) => {
			let open;
			globalThis[GATE] = new Promise((resolve) => {
				open = resolve;
			});
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true, diagnostics: true });
			await api.slothlet.api.add("relay", path.join(FIXTURE, "relay"), { id: "relay" });
			await api.relay;
			// Queued on `a`, whose load waits on the gate. Replayed once it loads, the setter writes through the api as it is by
			// then: below a node `a` that loaded, through a stand-in for `a.deep`.
			api.relay.a.w.obj.s = 1;
			let held;
			globalThis[RELAY] = () => (held = api.relay.a.deep.t.getterOnly);
			// A reload of the mount or the base waits for the load in flight, so it is started now and awaited once the gate is open.
			const reloaded = reloadPath === null ? null : api.slothlet.api.reload(reloadPath);
			if (!waitsForLoad) await reloaded;
			delete globalThis[GATE];
			open();
			await reloaded;
			await api.relay.a.w;
			// The setter ran: it handed the node it wrote through to the test.
			expect(held).toBeDefined();
			expect(await settled(held)).toBe("LAZY_WRITE_REFUSED");
		});

		it("follows the successor for a node loading while its folder reloads, after its queued change replays (reload mnt.q)", async () => {
			rmSync(HELD_ROOT, { recursive: true, force: true });
			writeHeld("v1");
			let open;
			globalThis[HELD_GATE] = new Promise((resolve) => {
				open = resolve;
			});
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true, diagnostics: true });
			await api.slothlet.api.add("mnt", path.join(HELD_ROOT, "mnt"), { id: "mnt" });
			await api.mnt;
			const held = api.mnt.q;
			// Reading a member of the folder starts its load, which waits on the gate; the write queues behind it.
			await startGatedLoad(() => held.w);
			held.w.queued = 7;
			writeHeld("v2");
			// A reload of the folder waits for the load in flight, so it is started now and awaited once the gate is open.
			const reloaded = api.slothlet.api.reload("mnt.q");
			delete globalThis[HELD_GATE];
			open();
			await reloaded;
			await held.w;
			// The change queued on the node replayed on it, and is seen through the path and through the held reference.
			expect(api.mnt.q.w.queued).toBe(7);
			expect(held.w.queued).toBe(7);
			// The reference held to the node reads the reloaded file, and a write goes both ways.
			expect(await held.w.v()).toBe("v2");
			expect(await api.mnt.q.w.v()).toBe("v2");
			held.w.fromHeld = 1;
			api.mnt.q.w.fromApi = 2;
			expect(api.mnt.q.w.fromHeld).toBe(1);
			expect(held.w.fromApi).toBe(2);
		});

		it("follows the successor when the load it was waiting on fails (reload mnt.q)", async () => {
			rmSync(HELD_ROOT, { recursive: true, force: true });
			writeHeld("v1", true);
			let open;
			globalThis[HELD_GATE] = new Promise((resolve) => {
				open = resolve;
			});
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true, diagnostics: true });
			await api.slothlet.api.add("mnt", path.join(HELD_ROOT, "mnt"), { id: "mnt" });
			await api.mnt;
			const held = api.mnt.q;
			// The first file waits on its gate and then fails; nothing is queued on it, so the reload of the folder does not wait.
			await startGatedLoad(() => held.w);
			writeHeld("v2");
			await api.slothlet.api.reload("mnt.q");
			// The reload's file is not gated, so the successor loads before the gate opens.
			await api.mnt.q.w.v();
			delete globalThis[HELD_GATE];
			open();
			await settled(held.w);
			expect(await held.w.v()).toBe("v2");
			expect(await api.mnt.q.w.v()).toBe("v2");
			held.w.fromHeld = 1;
			expect(api.mnt.q.w.fromHeld).toBe(1);
		});

		it("follows the successor for a node loading below a loaded node while its path reloads (reload mnt.r)", async () => {
			rmSync(HELD_ROOT, { recursive: true, force: true });
			writeHeld("v1");
			let open;
			globalThis[HELD_GATE] = new Promise((resolve) => {
				open = resolve;
			});
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true, diagnostics: true });
			await api.slothlet.api.add("mnt", path.join(HELD_ROOT, "mnt"), { id: "mnt" });
			await api.mnt;
			// `r` loads first; `r.deep` is the node still loading when `r` reloads.
			await api.mnt.r.plain();
			const held = api.mnt.r;
			await startGatedLoad(() => held.deep.w);
			held.deep.w.queued = 7;
			writeHeld("v2");
			// The reload waits for the loads in flight, so it is started now and awaited once the gate is open.
			const reloaded = api.slothlet.api.reload("mnt.r");
			delete globalThis[HELD_GATE];
			open();
			await reloaded;
			await held.deep.w;
			// The change queued on the node still loading replayed on it, and is seen through both.
			expect(api.mnt.r.deep.w.queued).toBe(7);
			// The successor loaded from its file and kept the file's members beside the carried write: it is no plain object put there.
			expect(typeof api.mnt.r.deep.w.v).toBe("function");
			expect(await api.mnt.r.deep.w.v()).toBe("v2");
			expect(Object.keys(api.mnt.r.deep.w)).toEqual(expect.arrayContaining(["v", "queued"]));
			expect(await held.deep.w.v()).toBe("v2");
			held.deep.w.fromHeld = 1;
			expect(api.mnt.r.deep.w.fromHeld).toBe(1);
		});
	}
);

afterAll(() => {
	rmSync(HELD_ROOT, { recursive: true, force: true });
});
