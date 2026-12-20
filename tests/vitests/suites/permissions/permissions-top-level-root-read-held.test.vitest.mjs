/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-top-level-root-read-held.test.vitest.mjs
 *	@Date: 2026-12-19T15:26:28-08:00 (1797722788)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:10:30-08:00 (1797725430)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An api node a file's top level reads straight off the api root as the file loads (the host's api kept on
 * a global) is held to the file, as a node read below the root is (docs/PERMISSIONS.md, "File-level code has its own
 * permission path"; #1716): kept on a global, in a closure or in a `Map` without ever being handed to a call, a call made
 * through it later by the host or by a leaf is decided for the file's module path as well, whether it is called, called
 * through its member's description or through the descriptions of all its members. That holds for a namespace node the
 * host froze, read straight off it as well, and for a callable node at the root. The view is not `===` the host's node,
 * and an allow rule for the file's module path lets the call through. Both runtimes, eager and lazy, with no rule, under
 * a deny rule on the file's module path, and under a deny rule a narrower allow rule overrides.
 *
 * @description
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` returns "S"), `hidden/hidden.mjs` (a default
 * function returning "H", so `api.hidden` is a callable node), `relay.mjs` (`call(fn)` calls `fn()`) and `store.mjs`
 * (`keep(value)` stores what it is handed, `fire(...keys)` reads the stored value down `keys` and calls what it finds). A module mounted at `mnt` holds
 * `q/w.mjs`, whose module path is `mnt.q.w`; its top level reads `secret` (or `hidden`) off the host's api, kept on a
 * global, and keeps it on another global without handing it to any call. The host then reads it from there. Every
 * step is awaited; no timers.
 * @module tests/vitests/suites/permissions/permissions-top-level-root-read-held
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-top-level-root-read-held");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FILE = path.join(MOUNT, "q", "w.mjs");
const HOST = "__slothletRootReadHeldHost";
const KEPT = "__slothletRootReadHeldKept";
const DENIED = "PERMISSION_DENIED:mnt.q.w";

const STORE = [
	`let held;`,
	`export function keep(value) {`,
	`\theld = value;`,
	`\treturn typeof value;`,
	`}`,
	`export function fire(...keys) {`,
	`\tlet found = held;`,
	`\tfor (const key of keys) found = found[key];`,
	`\treturn found();`,
	`}`,
	``
].join("\n");

/**
 * Builds the source of `q/w.mjs`: its top level runs `line`, which keeps what it read on `globalThis[KEPT]`.
 * @param {string} line - The top-level line.
 * @returns {string} The file's source.
 */
function topLevel(line) {
	return [`const H = globalThis.${HOST};`, line, `export function f() {`, `\treturn true;`, `}`, ``].join("\n");
}

/**
 * What a call answered: its value, or the error's code and the caller it names.
 * @param {function(): *} call - The call.
 * @returns {Promise<string>} The answer.
 */
async function answerOf(call) {
	try {
		return await call();
	} catch (error) {
		return `${error?.code ?? String(error)}:${/caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null}`;
	}
}

// Where the file's top level keeps the namespace it read off the root, and how the host reads it back.
const keeps = [
	{ name: "on a global", line: `globalThis.${KEPT} = { ns: H.secret };`, read: (kept) => kept.ns },
	{ name: "in a closure", line: `const ns = H.secret;\nglobalThis.${KEPT} = { give: () => ns };`, read: (kept) => kept.give() },
	{ name: "in a Map", line: `globalThis.${KEPT} = new Map([["ns", H.secret]]);`, read: (kept) => kept.get("ns") }
];

const sets = [
	{ name: "no rule", rules: [], fired: "S", hidden: "H" },
	{
		name: "a deny rule on the file's module path",
		rules: [
			{ caller: "mnt.q.w", target: "secret.**", effect: "deny" },
			{ caller: "mnt.q.w", target: "hidden", effect: "deny" }
		],
		fired: DENIED,
		hidden: DENIED
	},
	{
		name: "a deny rule a narrower allow rule for the file overrides",
		rules: [
			{ caller: "mnt.**", target: "secret.**", effect: "deny" },
			{ caller: "mnt.**", target: "hidden", effect: "deny" },
			// The file is the only one of its folder, so its top level runs as the folder's path too.
			{ caller: "mnt.q", target: "secret.get", effect: "allow" },
			{ caller: "mnt.q", target: "hidden", effect: "allow" },
			{ caller: "mnt.q.w", target: "secret.get", effect: "allow" },
			{ caller: "mnt.q.w", target: "hidden", effect: "allow" }
		],
		fired: "S",
		hidden: "H"
	}
];

const rows = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) {
		for (const frozen of [false, true]) rows.push({ runtime, mode, frozen, state: frozen ? "frozen" : "open" });
	}
}

describe.each(rows)("an api node a file's top level reads off the api root > $runtime / $mode / $state", ({ runtime, mode, frozen }) => {
	let api;

	beforeEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(BASE, { recursive: true });
		mkdirSync(path.dirname(FILE), { recursive: true });
		writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
		// A folder's self-named file with a default function: a callable node at the root, not the root's own function.
		mkdirSync(path.join(BASE, "hidden"), { recursive: true });
		writeFileSync(path.join(BASE, "hidden", "hidden.mjs"), `export default function hidden() {\n\treturn "H";\n}\n`);
		writeFileSync(path.join(BASE, "relay.mjs"), `export function call(fn) {\n\treturn fn();\n}\n`);
		writeFileSync(path.join(BASE, "store.mjs"), STORE);
	});

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis[HOST];
		delete globalThis[KEPT];
		rmSync(ROOT, { recursive: true, force: true });
	});

	/**
	 * Writes `q/w.mjs`, builds the instance with the rules, freezes `api.secret` for a frozen row, mounts the module at
	 * `mnt` and loads the file.
	 * @param {string} source - The file's source.
	 * @param {object[]} rules - The permission rules.
	 * @returns {Promise<void>}
	 */
	async function build(source, rules) {
		writeFileSync(FILE, source);
		api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", rules } });
		globalThis[HOST] = api;
		if (frozen) {
			expect(await api.secret.get()).toBe("S");
			Object.freeze(api.secret);
			expect(Object.isFrozen(api.secret)).toBe(true);
		}
		await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
		expect(await api.mnt.q.w.f()).toBe(true);
	}

	describe.each(keeps)("a namespace kept $name", ({ line, read }) => {
		it.each(sets)("a call the host makes through it is decided for the file, $name", async ({ rules, fired }) => {
			await build(topLevel(line), rules);
			const ns = read(globalThis[KEPT]);
			expect(await answerOf(() => ns.get())).toBe(fired);
		});

		it.each(sets)("a call through its member's description is decided for the file, $name", async ({ rules, fired }) => {
			await build(topLevel(line), rules);
			const ns = read(globalThis[KEPT]);
			expect(await answerOf(() => Object.getOwnPropertyDescriptor(ns, "get").value())).toBe(fired);
			expect(await answerOf(() => Object.getOwnPropertyDescriptors(ns).get.value())).toBe(fired);
		});

		it.each(sets)("a call a leaf makes through it is decided for the file, $name", async ({ rules, fired }) => {
			await build(topLevel(line), rules);
			const ns = read(globalThis[KEPT]);
			expect(await answerOf(() => api.relay.call(ns.get))).toBe(fired);
			expect(await api.store.keep(ns)).toBe("object");
			expect(await answerOf(() => api.store.fire("get"))).toBe(fired);
		});

		it.each(sets)("is not the host's node, and the host's own node answers the host, $name", async ({ rules }) => {
			await build(topLevel(line), rules);
			const ns = read(globalThis[KEPT]);
			// In plain JS the value read is the host's own object; the file's view of it is a value of its own.
			const twin = {};
			expect(twin === twin).toBe(true);
			expect(ns !== api.secret).toBe(true);
			expect(ns.get !== api.secret.get).toBe(true);
			expect(await api.secret.get()).toBe("S");
		});

		it.each(sets)("reads, lists and describes as the node does, $name", async ({ rules }) => {
			await build(topLevel(line), rules);
			const ns = read(globalThis[KEPT]);
			expect(Object.keys(ns)).toEqual(Object.keys(api.secret));
			expect(typeof ns.get).toBe("function");
			expect(Object.isFrozen(ns)).toBe(frozen);
		});
	});

	// A member read straight off a node the file read off the root, frozen or not, is held the same way.
	describe("a member read straight off a namespace read off the root", () => {
		const line = `globalThis.${KEPT} = { g: H.secret.get, m: new Map([["g", H.secret.get]]) };`;

		it.each(sets)("called by the host, a leaf, or out of a Map, is decided for the file, $name", async ({ rules, fired }) => {
			await build(topLevel(line), rules);
			const { g, m } = globalThis[KEPT];
			expect(await answerOf(() => g())).toBe(fired);
			expect(await answerOf(() => api.relay.call(g))).toBe(fired);
			expect(await api.store.keep(g)).toBe("function");
			expect(await answerOf(() => api.store.fire())).toBe(fired);
			expect(await answerOf(() => m.get("g")())).toBe(fired);
		});

		it.each(sets)("is not the host's node, $name", async ({ rules }) => {
			await build(topLevel(line), rules);
			expect(globalThis[KEPT].g !== api.secret.get).toBe(true);
			expect(await api.secret.get()).toBe("S");
		});
	});

	// A callable node at the root, read off it, is held the same way.
	describe("a callable node read off the root", () => {
		const line = `globalThis.${KEPT} = { h: H.hidden, m: new Map([["h", H.hidden]]) };`;

		it.each(sets)("called by the host, a leaf, or out of a Map, is decided for the file, $name", async ({ rules, hidden }) => {
			await build(topLevel(line), rules);
			const { h, m } = globalThis[KEPT];
			expect(await answerOf(() => h())).toBe(hidden);
			expect(await answerOf(() => api.relay.call(h))).toBe(hidden);
			expect(await answerOf(() => m.get("h")())).toBe(hidden);
			expect(h !== api.hidden).toBe(true);
			expect(await api.hidden()).toBe("H");
		});

		it.each(sets)("described off the root, is held the same way, $name", async ({ rules, hidden }) => {
			await build(
				topLevel(
					`globalThis.${KEPT} = { d: Object.getOwnPropertyDescriptor(H, "hidden").value, all: Object.getOwnPropertyDescriptors(H).hidden.value };`
				),
				rules
			);
			const { d, all } = globalThis[KEPT];
			expect(await answerOf(() => d())).toBe(hidden);
			expect(await answerOf(() => all())).toBe(hidden);
		});
	});

	// A namespace read off the root by spreading it, or listing its values, is held the same way.
	it.each(sets)("a namespace read off the root by spreading it or listing its values is held, $name", async ({ rules, fired }) => {
		await build(
			topLevel(`globalThis.${KEPT} = { spread: { ...H }.secret, values: Object.entries(H).find(([k]) => k === "secret")[1] };`),
			rules
		);
		const { spread, values } = globalThis[KEPT];
		expect(await answerOf(() => spread.get())).toBe(fired);
		expect(await answerOf(() => values.get())).toBe(fired);
	});
});
