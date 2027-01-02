/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-top-level-flow.test.vitest.mjs
 *	@Date: 2026-12-28T00:30:00-08:00 (1798446600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T00:30:00-08:00 (1798446600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Who is running while a file loads (docs/PERMISSIONS.md, "File-level code has its own permission path";
 * #1716): the host's own flow a loading file only waits for is the host's; the top level's call waits for a principal a
 * rule needs, as any module's call does; a node taken off a closed root past 1024 frames is decided as a near one is; and a leaf's function the top level hands to another module is held to the file. Both runtimes, eager and lazy.
 *
 * @description
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` returns "S") and `relay.mjs` (`call(fn)` calls what
 * it is handed, `start(fn)` calls it and keeps what it returns on the fixture); a module mounted at `mnt` holds one file in `q/`, module path `mnt.q.<file>`. Each row's file has a name of its own:
 * under vitest an ES module's text is remembered by its path. The host's work waits on gates the test opens; there are no
 * timers.
 * @module tests/vitests/suites/permissions/permissions-top-level-flow
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-top-level-flow");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FIX = "__slothletTopLevelFlow";
const deny = [{ caller: "mnt.**", target: "secret.**", effect: "deny" }];
const sets = [
	{ name: "no rule", rules: [] },
	{ name: "a deny rule on mnt.**", rules: deny }
];

/**
 * What an access gave: its value (the word "node" for an object), or the refusal as `code:caller`.
 * @param {function(): *} access - The access.
 * @returns {Promise<string>} The answer.
 */
async function answer(access) {
	try {
		const value = await access();
		return typeof value === "string" ? value : "node";
	} catch (error) {
		return `${error.code}:${/caller '([^']*)'/.exec(error.message)?.[1] ?? null}`;
	}
}

/**
 * A promise with what settles it.
 * @returns {{opened: Promise<void>, open: function(): void}} The gate.
 */
function gate() {
	let open;
	const opened = new Promise((resolve) => (open = resolve));
	return { opened, open };
}

describe.each(["async", "live"])("who is running while a file loads, %s runtime", (runtime) => {
	describe.each(["eager", "lazy"])("%s mode", (mode) => {
		let api;
		let fix;
		let file;
		let refused;

		/**
		 * Composes the instance, with `lines` as the top level of `mnt/q/<name>.mjs` (`T` is the fixture on the global).
		 * @param {string} name - The file's name, no other row's.
		 * @param {Array<string>} lines - The top-level lines.
		 * @param {object} permissions - The permission options.
		 * @param {string} [type="mjs"] - The file's extension.
		 * @returns {Promise<void>}
		 */
		async function build(name, lines, permissions, type = "mjs") {
			file = name;
			refused = `PERMISSION_DENIED:mnt.q.${name}`;
			writeFileSync(
				path.join(MOUNT, "q", `${name}.${type}`),
				[
					`const T = globalThis.${FIX};`,
					...lines,
					type === "cjs" ? `module.exports.f = function f() {` : `export function f() {`,
					`\treturn true;`,
					`}`,
					``
				].join("\n")
			);
			api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", ...permissions } });
			fix.api = api;
			fix.answer = answer;
			fix.log = [];
			await api.secret.get();
			await api.relay.call(() => true);
		}

		/**
		 * Mounts the module and has its file load.
		 * @returns {Promise<void>}
		 */
		async function load() {
			await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			expect(await api.mnt.q[file].f()).toBe(true);
		}

		beforeEach(() => {
			rmSync(ROOT, { recursive: true, force: true });
			mkdirSync(BASE, { recursive: true });
			mkdirSync(path.join(MOUNT, "q"), { recursive: true });
			writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
			writeFileSync(
				path.join(BASE, "relay.mjs"),
				`export function call(fn) {\n\treturn fn();\n}\nexport function start(fn) {\n\tglobalThis.${FIX}.work = fn();\n\treturn true;\n}\n`
			);
			fix = globalThis[FIX] = {};
		});

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = undefined;
			delete globalThis[FIX];
			rmSync(ROOT, { recursive: true, force: true });
		});

		describe.each(sets)("$name", ({ rules }) => {
			it("a call in a flow the host started before the load, which the file awaits, is the host's", async () => {
				await build("parked", [`T.parked.open();`, `T.log.push(await T.work);`], { rules });
				const go = gate();
				fix.parked = gate();
				const hostWork = async () => {
					await go.opened;
					const first = await answer(() => api.secret.get());
					await null;
					return [first, await answer(() => api.secret.get())].join();
				};
				fix.work = hostWork();
				const loaded = load();
				await fix.parked.opened;
				go.open();
				await loaded;
				expect(fix.log).toEqual(["S,S"]);
			});

			it("a call in a flow the host starts while the file waits, which the file then awaits, is the host's", async () => {
				await build(
					"started",
					[`T.parked.open();`, `await T.started.opened;`, `const work = T.work;`, `T.awaiting.open();`, `T.log.push(await work);`],
					{
						rules
					}
				);
				fix.parked = gate();
				fix.started = gate();
				fix.awaiting = gate();
				const hostWork = async () => {
					await fix.awaiting.opened;
					await null;
					return api.secret.get();
				};
				const loaded = load();
				await fix.parked.opened;
				fix.work = hostWork();
				fix.started.open();
				await loaded;
				expect(fix.log).toEqual(["S"]);
			});

			it("a read off a closed root in the host's flow the file awaits is the host's", async () => {
				await build("closed", [`if (T.go) {`, `\tT.parked.open();`, `\tT.log.push(await T.work);`, `}`], { rules });
				await load();
				Object.freeze(api);
				const go = gate();
				fix.parked = gate();
				fix.go = true;
				const hostWork = async () => {
					await go.opened;
					return answer(() => [api.secret][0]);
				};
				fix.work = hostWork();
				const loaded = (async () => {
					await api.slothlet.api.reload("mnt-mod");
					await api.mnt.q[file].f();
				})();
				await fix.parked.opened;
				go.open();
				await loaded;
				expect(fix.log).toEqual(["node"]);
			});

			it("a host function the file calls acts for the file after an await of its own", async () => {
				await build("later", [`T.log.push(await T.answer(() => T.later()));`], { rules });
				fix.later = async () => {
					await null;
					await null;
					return api.secret.get();
				};
				await load();
				expect(fix.log).toEqual([rules.length ? refused : "S"]);
			});

			it("a leaf's function the top level hands to another module is held to the file", async () => {
				await build("handed", [`T.log.push(await T.answer(() => T.api.relay.call(T.api.secret.get)));`], { rules });
				await load();
				expect(fix.log).toEqual([rules.length ? refused : "S"]);
			});

			it("a node taken off a closed root past 1024 frames is refused where a rule could reach it", async () => {
				await build("deep", [`if (T.go) T.log.push(await T.answer(() => [T.deep(1100)][0]));`], { rules });
				await load();
				Object.freeze(api);
				fix.go = true;
				fix.deep = function deep(depth) {
					return depth > 0 ? deep(depth - 1) : api.secret;
				};
				await api.slothlet.api.reload("mnt-mod");
				await api.mnt.q[file].f();
				expect(fix.log).toEqual([rules.length ? refused : "node"]);
			});
		});

		const starts = [
			{ name: "no rule", caller: null, expected: "S" },
			{ name: "a deny on the leaf", caller: "relay.**", expected: "PERMISSION_DENIED:relay.start" }
		];
		it.each(starts)("work a leaf the top level called started, which the file only awaits, runs under that leaf: $name", async (row) => {
			const rules = row.caller === null ? [] : [{ caller: row.caller, target: "secret.**", effect: "deny" }];
			await build(
				`leafwork${starts.indexOf(row)}`,
				[
					`T.api.relay.start(T.later);`,
					`let answer;`,
					`try {`,
					`\tanswer = await T.work;`,
					`} catch (error) {`,
					`\tanswer = await T.answer(() => Promise.reject(error));`,
					`}`,
					`T.log.push(answer);`
				],
				{ rules }
			);
			fix.later = async () => {
				await null;
				await null;
				return api.secret.get();
			};
			await load();
			expect(fix.log).toEqual([row.expected]);
		});

		const crossed = [
			{ name: "no rule", caller: null },
			{ name: "a deny on the file that started it", caller: "mnt.**" },
			{ name: "a deny on the file that awaits it", caller: "two.**" }
		];
		it.each(crossed)("work one loading file started, which another only awaits, is the first file's: $name", async (row) => {
			const rules = row.caller === null ? [] : [{ caller: row.caller, target: "secret.**", effect: "deny" }];
			const second = `awaits${crossed.indexOf(row)}`;
			mkdirSync(path.join(ROOT, "two", "q"), { recursive: true });
			writeFileSync(
				path.join(ROOT, "two", "q", `${second}.mjs`),
				[
					`const T = globalThis.${FIX};`,
					`await T.started.opened;`,
					`T.log.push(await T.answer(() => T.work));`,
					`T.done.open();`,
					`export function f() {`,
					`\treturn true;`,
					`}`,
					``
				].join("\n")
			);
			await build(`begins${crossed.indexOf(row)}`, [`T.work = T.later();`, `T.started.open();`, `await T.done.opened;`], { rules });
			fix.started = gate();
			fix.done = gate();
			const go = gate();
			fix.later = async () => {
				await go.opened;
				await null;
				return api.secret.get();
			};
			const loads = Promise.all([
				load(),
				(async () => {
					await api.slothlet.api.add("two", path.join(ROOT, "two"), { id: "two-mod" });
					await api.two.q[second].f();
				})()
			]);
			await fix.started.opened;
			go.open();
			await loads;
			expect(fix.log).toEqual([row.caller === "mnt.**" ? refused : "S"]);
		});

		const asked = [
			{ name: "a deny on the leaf that asked", caller: "relay.**" },
			{ name: "a deny on the file", caller: "mnt.**" }
		];
		it.each(asked)("a host function a file awaits in a reload a leaf asked for acts for the file alone: $name", async (row) => {
			await build(`asked${asked.indexOf(row)}`, [`T.log.push(await T.later().catch((error) => T.answer(() => Promise.reject(error))));`], {
				rules: [{ caller: row.caller, target: "secret.**", effect: "deny" }]
			});
			fix.later = async () => {
				await null;
				await null;
				return api.secret.get();
			};
			await load();
			await api.relay.call(() => api.slothlet.api.reload("mnt-mod"));
			await api.mnt.q[file].f();
			const expected = row.caller === "mnt.**" ? refused : "S";
			expect(fix.log).toEqual([expected, expected]);
		});

		const failed = [
			{ name: "no rule", caller: null },
			{ name: "a deny on the file", caller: "mnt.**" }
		];
		it.each(failed)("a leaf's function the top level kept before its load failed is held to the file: $name", async (row) => {
			const rules = row.caller === null ? [] : [{ caller: row.caller, target: "secret.**", effect: "deny" }];
			await build(`fails${failed.indexOf(row)}`, [`T.taken = T.api.secret.get;`, `await null;`, `throw new Error("half");`], { rules });
			await expect(load()).rejects.toThrow();
			expect(await answer(() => fix.taken())).toBe(row.caller === null ? "S" : refused);
		});

		it("work the top level started that nothing awaits yet is the file's", async () => {
			await build("early", [`T.work = T.later();`, `T.started.open();`, `await T.done.opened;`], { rules: deny });
			fix.started = gate();
			fix.done = gate();
			const go = gate();
			fix.later = async () => {
				await go.opened;
				return answer(() => api.secret.get());
			};
			const loaded = load();
			await fix.started.opened;
			go.open();
			const got = await fix.work;
			fix.done.open();
			await loaded;
			expect(got).toBe(refused);
		});

		it("a CommonJS file's direct call of its own leaf's function is held to a deny on the file alone, on a full reload too", async () => {
			await build(
				"common",
				[`function g() {`, `\treturn T.api.secret.get();`, `}`, `module.exports = { g };`, `T.log.push(T.answer(() => g()));`],
				{ rules: [{ caller: "mnt.q.common", target: "secret.**", effect: "deny" }] },
				"cjs"
			);
			await load();
			await api.slothlet.reload();
			expect(await api.mnt.q[file].f()).toBe(true);
			expect(await Promise.all(fix.log)).toEqual([refused, mode === "eager" ? `${refused}.g` : refused]);
		});

		const reloads = [
			{ name: "a leaf's own function, no rule", kept: "g", denied: null, expected: () => "S" },
			{ name: "a leaf's own function, a deny on the leaf", kept: "g", denied: "g", expected: () => `${refused}.g` },
			{ name: "a leaf's own function, a deny on another leaf", kept: "g", denied: "f", expected: () => "S" },
			{ name: "a closure of the top level, no rule", kept: "own", denied: null, expected: () => "S" },
			{ name: "a closure of the top level, a deny on a leaf", kept: "own", denied: "g", expected: () => "S" },
			{ name: "a closure a leaf made, a deny on that leaf", kept: "made", denied: "g", expected: () => `${refused}.g` }
		];
		it.each(reloads)("called by the next copy's top level after two full reloads: $name", async ({ kept, denied, expected }) => {
			const name = `kept${reloads.findIndex((row) => row.kept === kept && row.denied === denied)}`;
			await build(
				name,
				[
					`const own = () => T.api.secret.get();`,
					`export function g(make) {`,
					`\tif (make) return () => T.api.secret.get();`,
					`\treturn T.api.secret.get();`,
					`}`,
					`const made = g(true);`,
					`if (T.kept) T.log.push(await T.answer(() => T.kept()));`,
					`else T.kept = { own, g, made }.${kept};`
				],
				{ rules: denied === null ? [] : [{ caller: `mnt.q.${name}.${denied}`, target: "secret.**", effect: "deny" }] }
			);
			await load();
			for (let i = 0; i < 2; i++) {
				await api.slothlet.reload();
				expect(await api.mnt.q[file].f()).toBe(true);
			}
			expect(fix.log).toEqual([expected(), expected()]);
		});

		it("a deny that needs a principal waits for it, on the first load and on a reload", async () => {
			await build("denies", [`T.log.push(await T.answer(() => T.api.secret.get()));`], {
				rules: [{ ...deny[0], requires: ["p"], condition: (_, { principals }) => principals.p.blocked }]
			});
			api.slothlet.permissions.principal.register("p", { key: () => "k", resolve: async () => ({ blocked: true }) });
			await load();
			api.slothlet.permissions.principal.invalidate("p");
			await api.slothlet.api.reload("mnt-mod");
			await api.mnt.q[file].f();
			expect(fix.log).toEqual([refused, refused]);
		});

		it("an allow that needs a principal waits for it under a deny policy, on the first load and on a reload", async () => {
			await build("allows", [`T.log.push(await T.answer(() => T.api.secret.get()));`], {
				policy: "deny",
				rules: [
					{ caller: "mnt.**", target: "secret.**", effect: "allow", requires: ["p"], condition: (_, { principals }) => principals.p.member }
				]
			});
			api.slothlet.permissions.principal.register("p", { key: () => "k", resolve: async () => ({ member: true }) });
			await load();
			api.slothlet.permissions.principal.invalidate("p");
			await api.slothlet.api.reload("mnt-mod");
			await api.mnt.q[file].f();
			expect(fix.log).toEqual(["S", "S"]);
		});
	});
});
