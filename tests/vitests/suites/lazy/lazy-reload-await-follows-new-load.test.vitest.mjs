/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-reload-await-follows-new-load.test.vitest.mjs
 *	@Date: 2026-12-19T04:49:56-08:00 (1797684596)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T04:59:10-08:00 (1797685150)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An await of a lazy node started before its folder reloads settles on the node as the reload left it,
 * once the load of the old file it waited on ends (#1693).
 *
 * @description
 * Fixture (written at run time): a module mounted at `mnt` (id `mntmod`) holding `q/w.mjs`, whose `v()` returns "v1".
 * The v1 file waits at a gate the test controls before it finishes loading. The test starts `await api.mnt.q.w` (or
 * `await api.mnt.q.w.v`), waits until the load is held at the gate, rewrites the file to return "v2", awaits the
 * reload (by `mnt.q`, by `mnt` and by the module id), opens the gate, and awaits the read it started before the
 * reload. In the second group the v2 file waits at a second gate too: a read after the reload starts the newer load,
 * the old load ends while the newer one is held (the old file runs to its end, and one turn of the event loop lets
 * the rest of its load run), and the newer gate opens after. Every step is awaited; no timers.
 * @module tests/vitests/suites/lazy/lazy-reload-await-follows-new-load
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "lazy-reload-await-follows-new-load");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FILE = path.join(MOUNT, "q", "w.mjs");
const KEY_OLD = "__slothletAwaitFollowsGateOld";
const KEY_NEW = "__slothletAwaitFollowsGateNew";
const MODULE_ID = "mntmod";

/**
 * The source of a file whose `v()` returns `value`, held at the gate under `key` while it loads.
 * @param {string} value - What `v()` returns.
 * @param {string|null} key - The global the gate is read from, or null for no gate.
 * @returns {string} The file's source.
 */
function source(value, key) {
	const gate = key ? `const gate = globalThis.${key};\nif (gate) {\n\tgate.entered();\n\tawait gate.open;\n}\n` : "";
	const done = key ? `globalThis.${key}?.done();\n` : "";
	return `${gate}export function v() {\n\treturn "${value}";\n}\n${done}`;
}

/**
 * Installs a fresh gate under `key`.
 * @param {string} key - The global the file reads its gate from.
 * @returns {{ entered: Promise<void>, finished: Promise<void>, release: () => void }} The promise that settles once
 *   the load is held, the one that settles once the file's top level has run to its end, and the opener.
 */
function installGate(key) {
	let entered;
	let done;
	let release;
	const enteredP = new Promise((resolve) => (entered = resolve));
	const finished = new Promise((resolve) => (done = resolve));
	const open = new Promise((resolve) => (release = resolve));
	globalThis[key] = { entered, done, open };
	return { entered: enteredP, finished, release };
}

/**
 * Lets every job queued so far run, the rest of a load whose file has run to its end among them: one turn of the
 * event loop, not a wait for time to pass.
 * @returns {Promise<void>}
 */
function drainJobs() {
	return new Promise((resolve) => setImmediate(resolve));
}

const runtimes = ["async", "live"];
const reloads = [
	{ name: 'reload("mnt.q")', target: "mnt.q" },
	{ name: 'reload("mnt")', target: "mnt" },
	{ name: "reload(moduleID)", target: MODULE_ID }
];
const rows = runtimes.flatMap((runtime) => reloads.map((reload) => ({ runtime, ...reload })));

describe.each(rows)("an await started before its folder reloads > $runtime / $name", ({ runtime, target }) => {
	let api;

	beforeEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(BASE, { recursive: true });
		mkdirSync(path.dirname(FILE), { recursive: true });
		writeFileSync(path.join(BASE, "root.mjs"), `export function root() {\n\treturn "root";\n}\n`);
		writeFileSync(FILE, source("v1", KEY_OLD));
	});

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis[KEY_OLD];
		delete globalThis[KEY_NEW];
		rmSync(ROOT, { recursive: true, force: true });
	});

	/**
	 * Builds the instance with the module mounted.
	 * @returns {Promise<void>}
	 */
	async function start() {
		api = await slothlet({ base: BASE, runtime, mode: "lazy", silent: true });
		await api.slothlet.api.add("mnt", MOUNT, { id: MODULE_ID });
	}

	it("`await api.mnt.q.w` settles on the node answering from the new file", async () => {
		await start();
		const gate = installGate(KEY_OLD);
		const pending = (async () => await api.mnt.q.w)();
		await gate.entered;
		writeFileSync(FILE, source("v2", null));
		await api.slothlet.api.reload(target);
		gate.release();
		const node = await pending;
		expect(node).toBeDefined();
		expect(await node.v()).toBe("v2");
	});

	it("`await api.mnt.q.w.v` settles on a function returning the new file's value", async () => {
		await start();
		const gate = installGate(KEY_OLD);
		const pending = (async () => await api.mnt.q.w.v)();
		await gate.entered;
		writeFileSync(FILE, source("v2", null));
		await api.slothlet.api.reload(target);
		gate.release();
		const fn = await pending;
		expect(typeof fn).toBe("function");
		expect(await fn()).toBe("v2");
	});

	it("`await api.mnt.q.w` settles on the new file when a newer load is still held as the old one ends", async () => {
		await start();
		const oldGate = installGate(KEY_OLD);
		const pending = (async () => await api.mnt.q.w)();
		await oldGate.entered;
		writeFileSync(FILE, source("v2", KEY_NEW));
		await api.slothlet.api.reload(target);
		const newGate = installGate(KEY_NEW);
		const newer = (async () => await api.mnt.q.w)();
		await newGate.entered;
		oldGate.release();
		await oldGate.finished;
		await drainJobs();
		newGate.release();
		const [node, newerNode] = await Promise.all([pending, newer]);
		expect(node).toBeDefined();
		expect(await node.v()).toBe("v2");
		expect(await newerNode.v()).toBe("v2");
	});

	it("`await api.mnt.q.w.v` settles on the new file when a newer load is still held as the old one ends", async () => {
		await start();
		const oldGate = installGate(KEY_OLD);
		const pending = (async () => await api.mnt.q.w.v)();
		await oldGate.entered;
		writeFileSync(FILE, source("v2", KEY_NEW));
		await api.slothlet.api.reload(target);
		const newGate = installGate(KEY_NEW);
		const newer = (async () => await api.mnt.q.w.v)();
		await newGate.entered;
		oldGate.release();
		await oldGate.finished;
		await drainJobs();
		newGate.release();
		const [fn, newerFn] = await Promise.all([pending, newer]);
		expect(typeof fn).toBe("function");
		expect(await fn()).toBe("v2");
		expect(await newerFn()).toBe("v2");
	});
});
