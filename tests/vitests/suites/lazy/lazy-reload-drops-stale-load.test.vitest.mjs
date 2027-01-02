/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-reload-drops-stale-load.test.vitest.mjs
 *	@Date: 2026-12-19T04:08:42-08:00 (1797682122)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T04:16:58-08:00 (1797682618)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A lazy node that is still loading the old file when its folder reloads answers from the new file once
 * the old load ends, as eager does and as lazy does when the folder is read before the old load ends (#1693).
 *
 * @description
 * Fixture (written at run time): a module mounted at `mnt` holding `q/w.mjs`, whose `v()` returns "v1". The v1 file
 * waits at a gate the test controls before it finishes loading. The test awaits the node (`await api.mnt.q.w`), which
 * starts its load, waits until the load is held at the gate, rewrites the file to return "v2", awaits the reload (by
 * `mnt.q` and by `mnt`), opens the gate, awaits the held load, and only then calls `await api.mnt.q.w.v()`. Every step
 * is awaited; no timers.
 * @module tests/vitests/suites/lazy/lazy-reload-drops-stale-load
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "lazy-reload-drops-stale-load");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FILE = path.join(MOUNT, "q", "w.mjs");
const KEY = "__slothletStaleLoadGate1693";

const V1 = `const gate = globalThis.${KEY};\nif (gate) {\n\tgate.entered();\n\tawait gate.open;\n}\nexport function v() {\n\treturn "v1";\n}\n`;
const V2 = `export function v() {\n\treturn "v2";\n}\n`;

/**
 * Installs a fresh gate the v1 file waits at.
 * @returns {{ entered: Promise<void>, release: () => void }} The promise that settles once the load is held, and the opener.
 */
function installGate() {
	let entered;
	let release;
	const enteredP = new Promise((resolve) => (entered = resolve));
	const open = new Promise((resolve) => (release = resolve));
	globalThis[KEY] = { entered, open };
	return { entered: enteredP, release };
}

const runtimes = ["async", "live"];
const reloads = [
	{ name: 'reload("mnt.q")', path: "mnt.q" },
	{ name: 'reload("mnt")', path: "mnt" }
];
const rows = runtimes.flatMap((runtime) => reloads.map((reload) => ({ runtime, ...reload })));

describe.each(rows)("a load of the old file ending after its folder reloads > $runtime / $name", ({ runtime, path: reloadPath }) => {
	let api;

	beforeEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(BASE, { recursive: true });
		mkdirSync(path.dirname(FILE), { recursive: true });
		writeFileSync(path.join(BASE, "root.mjs"), `export function root() {\n\treturn "root";\n}\n`);
		writeFileSync(FILE, V1);
	});

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis[KEY];
		rmSync(ROOT, { recursive: true, force: true });
	});

	it("eager answers from the new file", async () => {
		writeFileSync(FILE, V2);
		api = await slothlet({ base: BASE, runtime, mode: "eager", silent: true });
		await api.slothlet.api.add("mnt", MOUNT);
		writeFileSync(FILE, `export function v() {\n\treturn "v3";\n}\n`);
		await api.slothlet.api.reload(reloadPath);
		expect(await api.mnt.q.w.v()).toBe("v3");
	});

	it("lazy answers from the new file when the folder is read before the old load ends", async () => {
		api = await slothlet({ base: BASE, runtime, mode: "lazy", silent: true });
		await api.slothlet.api.add("mnt", MOUNT);
		const gate = installGate();
		const held = (async () => {
			await api.mnt.q.w;
		})();
		await gate.entered;
		writeFileSync(FILE, V2);
		await api.slothlet.api.reload(reloadPath);
		expect(await api.mnt.q.w.v()).toBe("v2");
		gate.release();
		await held;
		expect(await api.mnt.q.w.v()).toBe("v2");
	});

	it("lazy answers from the new file when the folder is read only after the old load ends", async () => {
		api = await slothlet({ base: BASE, runtime, mode: "lazy", silent: true });
		await api.slothlet.api.add("mnt", MOUNT);
		const gate = installGate();
		const held = (async () => {
			await api.mnt.q.w;
		})();
		await gate.entered;
		writeFileSync(FILE, V2);
		await api.slothlet.api.reload(reloadPath);
		gate.release();
		await held;
		expect(await api.mnt.q.w.v()).toBe("v2");
	});
});
