/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-handed-function-write-1979.test.vitest.mjs
 *	@Date: 2026-12-27T23:19:33-08:00 (1798442373)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T23:36:01-08:00 (1798443361)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function a module handed out in plain data, called by the host later with the api or a view of a
 * run, writes by that module's own rules and ownership, and a refused write leaves the value as it was (#1979). A
 * helper file's function stands for the one api file importing it. With several importers nothing says which of them
 * the code runs for, so the write is not checked, whatever order the modules were added in. Each instance runs its own
 * copy of a module folder, so a second instance holding the same folder changes nothing. A write from code in a script
 * that is not its file's names no module and is not checked, while its reads of a ruled node are refused. A host function a
 * module runs writes as far as that module may, whether the module was called through the api or through a function it
 * handed out. The host's own writes are never refused, and with `caller.provenance` off a function writes as whoever
 * runs it.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import vm from "node:vm";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "module-handed-function-write-1979");
const DENIED = "PERMISSION_DENIED";
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";

const FILES = {
	"api/math.mjs": "export function add(a, b) { return a + b; }\n",
	"shared/both.mjs": "export const put = (v) => { v.gb.store.x = 1; };\n",
	"shared/one.mjs": "export const put = (v) => { v.gb.store.x = 1; };\n",
	"ga/ga.mjs": [
		'import { put } from "../shared/both.mjs";',
		'import { put as single } from "../shared/one.mjs";',
		"const sync = (v) => { v.gb.store.x = 1; return v.gb.store.x; };",
		"const last = (v) => { v.gb.store.x = 1; };",
		"const own = (v) => { v.ga.mine.x = 1; };",
		"const relay = (h) => h();",
		"export const mine = { x: 0 };",
		"export function run(h) { return h(); }",
		"export function outs() { return { d: { sync, last, own, put, single, relay } }; }",
		""
	].join("\n"),
	"gb/gb.mjs": [
		'import { put } from "../shared/both.mjs";',
		"export const store = { x: 0 };",
		"export function outs() { return { d: { put } }; }",
		""
	].join("\n"),
	// A module in a CommonJS file, which every instance loads from the same path.
	"two/two.cjs": [
		"const mine = { x: 0 };",
		"const set = (node) => { node.x = 1; };",
		"module.exports = { mine, outs: () => ({ d: { set } }) };",
		""
	].join("\n")
};

const COMBOS = ["live", "async"].flatMap((runtime) =>
	["eager", "lazy"].flatMap((mode) => ["precise", "fast"].map((attribution) => [runtime, mode, attribution]))
);

const deny = (caller) => ({ caller: `${caller}.**`, target: "gb.store.**:write", effect: "deny" });

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const [file, text] of Object.entries(FILES)) {
		mkdirSync(path.dirname(path.join(ROOT, file)), { recursive: true });
		writeFileSync(path.join(ROOT, file), text);
	}
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(COMBOS)(
	"a function a module handed out writes as that module: %s runtime, %s mode, %s attribution",
	(runtime, mode, attribution) => {
		let api = null;

		/**
		 * Boot an instance with `ga` and `gb` added.
		 * @param {Array<object>} [rules=[]] - The rules.
		 * @param {string[]} [order=["ga", "gb"]] - The order the modules are added in.
		 * @param {object} [caller={}] - More `permissions.caller` settings.
		 * @returns {Promise<void>}
		 */
		async function boot(rules = [], order = ["ga", "gb"], caller = {}) {
			api = await slothlet({
				base: path.join(ROOT, "api"),
				runtime,
				mode,
				silent: true,
				permissions: { mode: "on", policy: "allow", caller: { attribution, ...caller }, rules }
			});
			for (const name of order) await api.slothlet.api.add(name, path.join(ROOT, name));
			await api.gb.store;
			await api.ga.mine;
		}

		/**
		 * Run a write and tell how it ended and what the member holds afterwards.
		 * @param {Function} write - The write.
		 * @returns {Promise<[string, number]>} The code it was refused with, or "written", and the value.
		 */
		async function outcome(write) {
			let ended = "written";
			try {
				await write();
			} catch (error) {
				ended = error.code;
			}
			return [ended, await api.gb.store.x];
		}

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
		});

		it.each(["sync", "last"])("%s: a write to another module's member is refused, with no rule", async (name) => {
			await boot();
			const { d } = await api.ga.outs();
			expect(await outcome(() => d[name](api))).toEqual([NOT_OWNED, 0]);
		});

		it.each(["sync", "last"])("%s: a write a rule denies the module is refused", async (name) => {
			await boot([deny("ga")]);
			const { d } = await api.ga.outs();
			expect(await outcome(() => d[name](api))).toEqual([DENIED, 0]);
		});

		it("a write a rule grants the module lands", async () => {
			await boot([{ caller: "ga.**", target: "gb.store.**:write", effect: "allow" }]);
			const { d } = await api.ga.outs();
			expect(await outcome(() => d.last(api))).toEqual(["written", 1]);
		});

		it("a write to the module's own member lands", async () => {
			await boot([deny("ga")]);
			const { d } = await api.ga.outs();
			expect((await outcome(() => d.own(api)))[0]).toBe("written");
			expect(await api.ga.mine.x).toBe(1);
		});

		it("the host's own writes land, outside a run and in one", async () => {
			await boot([deny("ga"), deny("gb")]);
			expect(
				await outcome(() => {
					api.gb.store.x = 5;
				})
			).toEqual(["written", 5]);
			expect(
				await outcome(() =>
					api.slothlet.context.run({}, () => {
						api.gb.store.x = 6;
					})
				)
			).toEqual(["written", 6]);
		});

		it("the host's own assignments on the api are not refused, in and out of run.self", async () => {
			await boot([deny("ga"), deny("gb")]);
			api.extra = 1;
			expect(api.extra).toBe(1);
			await api.slothlet.context.run.self({}, (view) => {
				api.extra = 2;
				view.other = 3;
				expect(api.extra).toBe(2);
				expect(view.other).toBe(3);
			});
		});

		it.each([
			["called through the api", async (h) => api.ga.run(h)],
			["run by a function it handed out", async (h) => (await api.ga.outs()).d.relay(h)]
		])("a host function a module %s writes as far as that module may", async (_name, through) => {
			const write = () => {
				api.gb.store.x = 1;
			};
			await boot([deny("ga")]);
			expect(await outcome(() => through(write))).toEqual([DENIED, 0]);
			await api.slothlet.shutdown();
			await boot();
			expect(await outcome(() => through(write))).toEqual([NOT_OWNED, 0]);
		});

		it.runIf(attribution === "fast")("with provenance off the function writes as the host running it", async () => {
			await boot([deny("ga")], ["ga", "gb"], { provenance: false });
			const { d } = await api.ga.outs();
			expect(await outcome(() => d.last(api))).toEqual(["written", 1]);
		});

		describe("a second instance holding the same module folder changes nothing", () => {
			const rules = [
				["no rule", [], "written", NOT_OWNED],
				[
					"a deny",
					[
						{ caller: "two.**", target: "two.mine.**:write", effect: "deny" },
						{ caller: "two.**", target: "gb.store.**:write", effect: "deny" }
					],
					DENIED,
					DENIED
				]
			];

			it.each(rules)("with %s, its own member and another module's member", async (_name, list, own, other) => {
				await boot(list);
				await api.slothlet.api.add("two", path.join(ROOT, "two"));
				const first = api;
				await boot(list);
				await api.slothlet.api.add("two", path.join(ROOT, "two"));
				try {
					const { d } = await first.two.outs();
					const seen = [];
					for (const member of [first.two.mine, first.gb.store]) {
						await member.x;
						member.x = 0;
						let ended = "written";
						try {
							d.set(member);
						} catch (error) {
							ended = error.code;
						}
						seen.push([ended, await member.x]);
					}
					expect(seen).toEqual([
						[own, own === "written" ? 1 : 0],
						[other, 0]
					]);
				} finally {
					await first.slothlet.shutdown();
				}
			});

			it("as with one instance, another module's member is not owned", async () => {
				await boot();
				await api.slothlet.api.add("two", path.join(ROOT, "two"));
				const { d } = await api.two.outs();
				const store = api.gb.store;
				expect(await outcome(() => d.set(store))).toEqual([NOT_OWNED, 0]);
			});
		});

		it("code in a script that is not its module file's: a read of a ruled node is refused, a write is not checked", async () => {
			await boot([{ caller: "two.**", target: "gb.store.**", effect: "deny" }]);
			await api.slothlet.api.add("two", path.join(ROOT, "two"));
			await api.two.mine;
			const other = vm.runInThisContext("({ get: (view) => view.gb.store.x, set: (node) => { node.x = 1; } })", {
				filename: path.join(ROOT, "two", "two.cjs")
			});
			const store = api.gb.store;
			expect(await outcome(() => other.get(api))).toEqual([DENIED, 0]);
			expect(await outcome(() => other.set(store))).toEqual(["written", 1]);
		});

		describe("a helper file's function", () => {
			it("writes as the one module importing it", async () => {
				await boot([deny("ga")]);
				const { d } = await api.ga.outs();
				expect(await outcome(() => d.single(api))).toEqual([DENIED, 0]);
			});

			for (const order of [
				["ga", "gb"],
				["gb", "ga"]
			])
				for (const [name, rules] of [
					["no rule", []],
					["a deny on ga", [deny("ga")]],
					["a deny on gb", [deny("gb")]]
				])
					for (const from of ["ga", "gb"])
						it(`two modules import, handed out by ${from}, ${order[0]} added first, ${name}: the write is not checked`, async () => {
							await boot(rules, order);
							const { d } = await api[from].outs();
							expect(await outcome(() => d.put(api))).toEqual(["written", 1]);
						});
		});
	}
);
