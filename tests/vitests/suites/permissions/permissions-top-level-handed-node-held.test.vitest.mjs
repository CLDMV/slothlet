/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-top-level-handed-node-held.test.vitest.mjs
 *	@Date: 2026-12-19T13:23:24-08:00 (1797715404)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:56:58-08:00 (1797717418)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An api node a file's top level hands to a leaf as the file loads is held to the file (docs/PERMISSIONS.md,
 * "File-level code has its own permission path"; #1716): handing it over and storing it is allowed, as in plain
 * JavaScript, and a call made through it later, whoever makes it, is decided for the file's module path as well. The
 * node is held whether it is handed directly, boxed in an object, as an array element, nested two levels deep, or as the
 * receiver, on both runtimes, eager and lazy, with no rule and under a deny rule on the file's module path. After a full
 * reload of the instance, a function the first load kept on a global, called by the second load, is refused.
 *
 * @description
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` returns "S") and `store.mjs`, whose `keep(value)`
 * stores what it is handed and returns its `typeof`, whose `keepThis()` stores its receiver the same way, and whose
 * `fire(...keys)` reads the stored value down `keys` and calls what it finds. A module mounted at `mnt` holds `q/w.mjs`,
 * whose module path is `mnt.q.w`; its top level hands `secret.get` to `store` through the host's api (kept on a global)
 * and logs what `keep` returned. The host then calls `store.fire`. Every step is awaited; no timers.
 * @module tests/vitests/suites/permissions/permissions-top-level-handed-node-held
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-top-level-handed-node-held");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FILE = path.join(MOUNT, "q", "w.mjs");
const LOG = "__slothletHandedNodeHeldLog";
const HOST = "__slothletHandedNodeHeldHost";
const KEPT = "__slothletHandedNodeHeldKept";
const DENY = [{ caller: "mnt.q.w", target: "secret.**", effect: "deny" }];

const STORE = [
	`let held;`,
	`export function keep(value) {`,
	`\theld = value;`,
	`\treturn typeof value;`,
	`}`,
	`export function keepThis() {`,
	`\theld = this;`,
	`\treturn typeof this;`,
	`}`,
	`export function fire(...keys) {`,
	`\tlet found = held;`,
	`\tfor (const key of keys) found = found[key];`,
	`\treturn found();`,
	`}`,
	``
].join("\n");

/**
 * Builds the source of `q/w.mjs`: its top level runs `line`, which sets `answer`, then logs it.
 * @param {string} line - The top-level line.
 * @returns {string} The file's source.
 */
function topLevel(line) {
	return [
		`const H = globalThis.${HOST};`,
		`let answer;`,
		`try {`,
		`\t${line}`,
		`} catch (error) {`,
		`\tanswer = \`\${error?.code ?? String(error)}:\${/caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null}\`;`,
		`}`,
		`globalThis.${LOG}.push(answer);`,
		`export function f() {`,
		`\treturn true;`,
		`}`,
		``
	].join("\n");
}

/**
 * What a call answered: its value, or the error's code and the caller it names.
 * @param {function(): Promise<*>} call - The call.
 * @returns {Promise<string>} The answer.
 */
async function answerOf(call) {
	try {
		return await call();
	} catch (error) {
		return `${error?.code ?? String(error)}:${/caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null}`;
	}
}

const shapes = [
	{ name: "handed directly", line: `answer = await H.store.keep(H.secret.get);`, kept: "function", keys: [] },
	{ name: "boxed in an object", line: `answer = await H.store.keep({ fn: H.secret.get });`, kept: "object", keys: ["fn"] },
	{
		name: "boxed in a frozen object",
		line: `answer = await H.store.keep(Object.freeze({ fn: H.secret.get }));`,
		kept: "object",
		keys: ["fn"]
	},
	{ name: "as an array element", line: `answer = await H.store.keep([0, H.secret.get]);`, kept: "object", keys: ["1"] },
	{ name: "nested two levels deep", line: `answer = await H.store.keep({ a: { b: H.secret.get } });`, kept: "object", keys: ["a", "b"] },
	{ name: "as the receiver", line: `answer = await H.store.keepThis.call(H.secret.get);`, kept: "function", keys: [] },
	{ name: "as its folder's node", line: `answer = await H.store.keep({ folder: H.secret });`, kept: "object", keys: ["folder", "get"] }
];

const sets = [
	{ name: "no rule", rules: [], fired: "S" },
	{ name: "a deny rule on the file's module path", rules: DENY, fired: "PERMISSION_DENIED:mnt.q.w" }
];

const rows = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) rows.push({ runtime, mode });
}

describe.each(rows)("an api node a file's top level hands over as it loads > $runtime / $mode", ({ runtime, mode }) => {
	let api;

	beforeEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(BASE, { recursive: true });
		mkdirSync(path.dirname(FILE), { recursive: true });
		writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
		writeFileSync(path.join(BASE, "store.mjs"), STORE);
		globalThis[LOG] = [];
	});

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis[HOST];
		delete globalThis[LOG];
		delete globalThis[KEPT];
		rmSync(ROOT, { recursive: true, force: true });
	});

	/**
	 * Writes `q/w.mjs`, builds the instance with the rules, mounts the module at `mnt` and loads the file.
	 * @param {string} source - The file's source.
	 * @param {object[]} rules - The permission rules.
	 * @returns {Promise<void>}
	 */
	async function build(source, rules) {
		writeFileSync(FILE, source);
		api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", rules } });
		globalThis[HOST] = api;
		await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
		expect(await api.mnt.q.w.f()).toBe(true);
	}

	describe.each(shapes)("$name", ({ line, kept, keys }) => {
		it.each(sets)("is stored, and a later call through it is decided for the file, $name", async ({ rules, fired }) => {
			await build(topLevel(line), rules);
			expect(globalThis[LOG]).toEqual([kept]);
			expect(await answerOf(() => api.store.fire(...keys))).toBe(fired);
		});

		it.each(sets)("stored and never called, is allowed, $name", async ({ rules }) => {
			await build(topLevel(line), rules);
			expect(globalThis[LOG]).toEqual([kept]);
			expect(await api.secret.get()).toBe("S");
		});
	});

	it.each(sets)("a call a leaf makes through it at once is decided for the file, $name", async ({ rules, fired }) => {
		writeFileSync(path.join(BASE, "relay.mjs"), `export function run(box) {\n\treturn box.fn();\n}\n`);
		await build(topLevel(`answer = await H.relay.run({ fn: H.secret.get });`), rules);
		expect(globalThis[LOG]).toEqual([fired]);
	});

	it.each(sets)("only the node the file handed over is held, not the host's own, $name", async ({ rules, fired }) => {
		await build(topLevel(`answer = await H.store.keep({ fn: H.secret.get });`), rules);
		expect(await answerOf(() => api.store.fire("fn"))).toBe(fired);
		expect(await api.secret.get()).toBe("S");
	});

	// After a full reload the instance's id is a new one and its files load again: a function the first load kept on a
	// global is the code of the build the reload replaced, and the second load's call through it is refused, whatever the
	// rules.
	it.each(sets)("after a full reload, a function the first load kept is refused, $name", async ({ rules, fired }) => {
		await build(topLevel(`globalThis.${KEPT} ??= () => H.secret.get();\n\tanswer = await globalThis.${KEPT}();`), rules);
		expect(globalThis[LOG]).toEqual([fired]);
		await api.slothlet.reload();
		globalThis[HOST] = api;
		expect(await api.mnt.q.w.f()).toBe(true);
		expect(globalThis[LOG]).toHaveLength(2);
		expect(String(globalThis[LOG][1]).split(":")[0]).toBe("PERMISSION_DENIED");
	});
});
