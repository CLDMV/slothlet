/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-merged-accessor-member.test.vitest.mjs
 *	@Date: 2026-12-23T20:41:12-08:00 (1798087272)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:47:14-08:00 (1798825634)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member a merge or a second export gave a node, once the host or the module changes it (#1823).
 *
 * @description
 * Fixture `api_test_1823_merged_member`:
 * ```
 * add-base/p.mjs, add-base-data/p.mjs  `p`, with and without a data `me` of its own
 * add-one/addapi.mjs                   added onto `p`: the accessor `me`
 * swap-api, swap-add-base/-mod         an accessor merged onto `pane` that the module replaces
 * both-api/m.mjs, n.mjs                the same object, exported by two files
 * ```
 * Eager and lazy, async and live.
 *
 * @module tests/vitests/suites/run/run-merged-accessor-member
 */

import path from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";
import { makeSwap } from "../../../../api_tests/api_test_1823_merged_member/lib/swap.mjs";

const FIXTURE = path.resolve("api_tests/api_test_1823_merged_member");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)("merged members - $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load a fixture folder.
	 * @param {string} folder - The folder.
	 * @param {string} [collision] - The collision mode.
	 * @returns {Promise<object>} The api.
	 */
	async function load(folder, collision = "merge") {
		api = await slothlet({
			base: path.join(FIXTURE, folder),
			mode,
			runtime,
			silent: true,
			api: { collision: { mode: { initial: collision, api: collision } } }
		});
		return api;
	}

	describe.each([
		{ collision: "merge", base: "add-base" },
		{ collision: "merge-replace", base: "add-base" },
		{ collision: "merge-replace", base: "add-base-data" }
	])("the accessor added onto $base under $collision", ({ collision, base }) => {
		/**
		 * Load `p` and add the accessor onto it.
		 * @returns {Promise<void>}
		 */
		async function add() {
			await load(base, collision);
			await api.p.read();
			await api.slothlet.api.add("p", path.join(FIXTURE, "add-one"));
			await api.p.read();
		}

		it("the module reads nothing after the host deletes the member", async () => {
			await add();
			delete api.p.me;
			expect(await api.p.read()).toBeUndefined();
		});

		it("the module reads what the host writes after deleting the member", async () => {
			await add();
			delete api.p.me;
			api.p.me = 5;
			expect(await api.p.read()).toBe(5);
		});

		it("the host reads what the module writes after the host deletes the member", async () => {
			await add();
			delete api.p.me;
			await api.p.put(11);
			expect(api.p.me).toBe(11);
		});

		it("the module reads what the host defines at the member", async () => {
			await add();
			Object.defineProperty(api.p, "me", { value: 3, writable: true, enumerable: true, configurable: true });
			expect(await api.p.read()).toBe(3);
		});
	});

	describe.each(["merge", "merge-replace"])("an accessor the module replaces, merged at the build (%s)", (collision) => {
		// A lazy merge-replace of a file and a folder keeps the accessor as merge does.
		it("a write and the read after it use the new accessor's variable", async () => {
			await load("swap-api", collision);
			await api.pane.folderOnly;
			await api.pane.replace();
			api.pane.me = 5;
			const twin = makeSwap();
			twin.replace();
			twin.me = 5;
			expect(api.pane.me).toBe(twin.me);
		});
	});

	it("a write and the read after it use the new accessor's variable after api.add()", async () => {
		await load("swap-add-base");
		await api.pane.folderOnly;
		await api.slothlet.api.add("pane", path.join(FIXTURE, "swap-add-mod"));
		await api.pane.folderOnly;
		await api.pane.replace();
		api.pane.me = 5;
		const twin = makeSwap();
		twin.replace();
		twin.me = 5;
		expect(api.pane.me).toBe(twin.me);
	});

	describe.each(["remove", "store", "lock", "swap"])("an object two files export, changed by `%s` while a run is open", (change) => {
		it.each([
			{ through: "m", by: "n" },
			{ through: "n", by: "m" }
		])("a write in the run through $through runs the setter it had when the run opened", async ({ through, by }) => {
			await load("both-api");
			await api.m.me;
			await api.n.me;
			let opened;
			let release;
			const open = new Promise((resolve) => (opened = resolve));
			const go = new Promise((resolve) => (release = resolve));
			const running = api.slothlet.context.run.self({}, async (view) => {
				opened();
				await go;
				view[through].me = 5;
				return view[through].me;
			});
			await open;
			await api[by][change]();
			release();
			expect(await running).toBe(15);
		});
	});
});

/** A file alone under its own name, so its value is hoisted onto its mount, with what each one answers. */
const HOISTED = [
	{ kind: "function", source: "export function thing(x) {\n\treturn `base:${x}`;\n}\n", read: (node) => node("x"), answer: "base:x" },
	{ kind: "array", source: "export default [1, 2];\n", read: (node) => `${node[0]},${node.length}`, answer: "1,2" },
	{ kind: "Map", source: 'export default new Map([[1, "a"]]);\n', read: (node) => node.get(1), answer: "a" },
	{
		kind: "class instance",
		source: 'export default new (class Thing {\n\twho() {\n\t\treturn "k";\n\t}\n})();\n',
		read: (node) => node.who(),
		answer: "k"
	}
];

/** A file whose object holds a getter and setter over its own variable. */
const ACCESSOR_FILE = "let v = 1;\nexport default {\n\tget me() {\n\t\treturn `s:${v}`;\n\t},\n\tset me(x) {\n\t\tv = x;\n\t}\n};\n";

/** Where the getter and setter come from: a file beside the hoisted one, or a module merged onto the mount, with the kinds hoisted there. */
const BESIDE = [
	{ beside: "a sibling file", holder: (node) => node.side, kinds: ["function", "array", "Map", "class instance"] },
	{ beside: "a merged module", holder: (node) => node, kinds: ["function", "Map", "class instance"] }
];

const RELOADS = [
	{ by: "path", reload: (api) => api.slothlet.api.reload("thing") },
	{
		by: "id",
		reload: async (api, ids) => {
			for (const id of ids) await api.slothlet.api.reload(id);
		}
	},
	{ by: "a full reload", reload: (api) => api.slothlet.reload() }
];

describe.each(CONFIGS)("a hoisted mount beside a getter and setter - $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	describe.each(BESIDE)("in $beside", ({ beside, holder, kinds }) => {
		describe.each(HOISTED.filter(({ kind }) => kinds.includes(kind)))("$kind", ({ kind, source, read, answer }) => {
			// A function is read after each way of reloading; the other kinds after a full reload.
			const reloads = RELOADS.filter(({ by }) => kind === "function" || by === "a full reload");

			it.each(reloads)("answers as loaded after a reload by $by", async ({ reload }) => {
				const root = makeTestTmpDirSync("run-merged-accessor-member");
				const write = (folder, name, text) => {
					mkdirSync(path.join(root, folder), { recursive: true });
					writeFileSync(path.join(root, folder, name), text);
					return path.join(root, folder);
				};
				write("base", "b.mjs", "export const b = 1;\n");
				const own = write("thing", "thing.mjs", source);
				if (beside === "a sibling file") write("thing", "side.mjs", ACCESSOR_FILE);
				api = await slothlet({
					base: path.join(root, "base"),
					mode,
					runtime,
					silent: true,
					api: { collision: { mode: { api: "merge" } } }
				});
				const ids = [await api.slothlet.api.add("thing", own)];
				if (beside === "a merged module") ids.push(await api.slothlet.api.add("thing", write("extra", "addapi.mjs", ACCESSOR_FILE)));

				const answers = async () => {
					const first = await read(api.thing);
					if (beside === "a sibling file") await api.thing.side.me;
					const before = await holder(api.thing).me;
					holder(api.thing).me = 5;
					return [first, before, await holder(api.thing).me];
				};
				expect(await answers()).toEqual([answer, "s:1", "s:5"]);
				await reload(api, ids);
				expect(await answers()).toEqual([answer, "s:1", "s:5"]);
			});
		});
	});
});
