/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-reload-top-level-self.test.vitest.mjs
 *	@Date: 2026-12-19T06:23:13-08:00 (1797690193)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T06:23:13-08:00 (1797690193)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The top level of a lazy file a reload rewrote reads `self` as the file: with permissions on, after a
 * reload of a node that had loaded, it reaches another module's leaf, or is refused by a rule that denies it the leaf;
 * with permissions off it reaches the leaf also when the old file was still loading at the reload.
 *
 * @description
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` returns "S"). A module mounted at `mnt` holds
 * `q/w.mjs`, whose first version returns "v1" and can wait at a gate the test controls before it finishes loading. The
 * test rewrites the file so its top level reads `self.secret.get()` and keeps the answer (or the error code), awaits
 * `reload("mnt.q")`, and calls `v()`. In the permissions-off row the old load is held at the gate across the reload and
 * let go after it. Every step is awaited; no timers.
 * @module tests/vitests/suites/permissions/permissions-reload-top-level-self
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-reload-top-level-self");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FILE = path.join(MOUNT, "q", "w.mjs");
const KEY = "__slothletReloadTopLevelSelfGate";

const V1 = `const gate = globalThis.${KEY};\nif (gate) {\n\tgate.entered();\n\tawait gate.open;\n}\nexport function v() {\n\treturn "v1";\n}\n`;
const V2 = `import { self } from "@cldmv/slothlet/runtime";\nlet answer;\ntry {\n\tanswer = await self.secret.get();\n} catch (error) {\n\tanswer = error?.code ?? String(error);\n}\nexport function v() {\n\treturn answer;\n}\n`;

/**
 * Installs the gate the first version of the file waits at.
 * @returns {{ entered: Promise<void>, release: () => void }} The promise that settles once the load is held, and the opener.
 */
function installGate() {
	let entered;
	let release;
	const enteredP = new Promise((resolve) => (entered = resolve));
	const open = new Promise((resolve) => (release = resolve));
	globalThis[KEY] = { entered, open, release };
	return { entered: enteredP, release };
}

const RULES = [
	{ name: "no rules", rules: [], expected: "S" },
	{ name: "an allow rule", rules: [{ caller: "mnt.**", target: "secret.**", effect: "allow" }], expected: "S" },
	{ name: "a deny rule", rules: [{ caller: "mnt.**", target: "secret.**", effect: "deny" }], expected: "PERMISSION_DENIED" }
];
// The async runtime runs the deny rule only: with no rule or an allow rule, its answer to the top level of a lazy file
// it reloads is not covered here.
const rows = [];
for (const runtime of ["async", "live"]) {
	for (const rule of runtime === "live" ? RULES : RULES.filter((entry) => entry.expected !== "S")) rows.push({ runtime, ...rule });
}

describe.each(rows)("the top level of a lazy file a reload rewrote > $runtime / $name", ({ runtime, rules, expected }) => {
	let api;

	beforeEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(BASE, { recursive: true });
		mkdirSync(path.dirname(FILE), { recursive: true });
		writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
		writeFileSync(FILE, V1);
	});

	afterEach(async () => {
		// A row that failed with the load still held lets it go, so the instance shuts down.
		globalThis[KEY]?.release?.();
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis[KEY];
		rmSync(ROOT, { recursive: true, force: true });
	});

	/**
	 * Builds the lazy instance and mounts the module.
	 * @param {object} permissions - The permissions option.
	 * @returns {Promise<void>}
	 */
	async function build(permissions) {
		api = await slothlet({ base: BASE, runtime, mode: "lazy", silent: true, permissions });
		await api.slothlet.api.add("mnt", MOUNT);
	}

	it("reads self as the file after a reload of a node that had loaded, permissions on", async () => {
		await build({ mode: "on", rules });
		expect(await api.mnt.q.w.v()).toBe("v1");
		writeFileSync(FILE, V2);
		await api.slothlet.api.reload("mnt.q");
		expect(await api.mnt.q.w.v()).toBe(expected);
	});

	it("reads self as the file with the old load in flight at the reload, permissions off", async () => {
		await build({ mode: "off", rules });
		const gate = installGate();
		const held = (async () => void (await api.mnt.q.w))();
		await gate.entered;
		writeFileSync(FILE, V2);
		await api.slothlet.api.reload("mnt.q");
		gate.release();
		await held;
		expect(await api.mnt.q.w.v()).toBe("S");
	});
});
