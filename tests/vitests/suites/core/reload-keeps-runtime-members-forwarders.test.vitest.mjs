/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-keeps-runtime-members-forwarders.test.vitest.mjs
 *	@Date: 2026-12-12T13:25:00-08:00 (1797110700)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T13:25:00-08:00 (1797110700)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A field written through a node that fronts a class instance, an EventEmitter or a live view reads the value the reload loads (#1385).
 * @description
 * Writing a primitive through such a node puts a getter and setter on the node that forward the member to the value it
 * fronts. They are the framework's, not an accessor code defined, so a reload never keeps them: the member belongs to
 * the instance the reload loads, and a write after the reload reaches that instance, as it does when nothing was
 * written before. An accessor code defined on the node itself is kept and runs against the new instance.
 *
 * Rows: a class instance (own field, a getter reading it, a `#private` field), an EventEmitter (own field, its
 * listeners), a live view (`self.x = object`), and a user accessor on a class instance node; each reloaded by path, by
 * module id, as the base and as a full reload, in eager and lazy mode on both runtimes, under the root folder and an
 * `api.add()` mount, outside a run and inside a partial and a full run, with two reloads in a row. Each reload follows an
 * edit of the file, so the new value is the file's.
 *
 * @module tests/vitests/suites/core/reload-keeps-runtime-members-forwarders
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-keeps-runtime-members-forwarders");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mount");
const MOUNT_ID = "forwarders-mount";

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Write the fixture files with the number `n` as the files' own value, under `dir`.
 * @param {string} dir - The folder to write.
 * @param {string} selfPath - The dotted path the folder's files are at on the api (what `self` reads them as).
 * @param {number} n - The value the files hold.
 * @returns {void}
 */
function write(dir, selfPath, n) {
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		path.join(dir, "inst.mjs"),
		`class C {\n\tcount = ${n};\n\t#hid = ${n};\n\tget dbl() {\n\t\treturn this.count * 2;\n\t}\n\tget hid() {\n\t\treturn this.#hid;\n\t}\n\tbump() {\n\t\tthis.#hid += 1;\n\t\treturn this.#hid;\n\t}\n}\nexport default new C();\n`
	);
	writeFileSync(
		path.join(dir, "emit.mjs"),
		`import { EventEmitter } from "node:events";\nclass E extends EventEmitter {\n\tn = ${n};\n\t#hid = ${n};\n\tget dbl() {\n\t\treturn this.n * 2;\n\t}\n\tget hid() {\n\t\treturn this.#hid;\n\t}\n}\nexport default new E();\n`
	);
	writeFileSync(
		path.join(dir, "store.mjs"),
		`import { self } from "@cldmv/slothlet/runtime";\nexport function assign() {\n\tconst held = {\n\t\tn: ${n},\n\t\tget dbl() {\n\t\t\treturn this.n * 2;\n\t\t}\n\t};\n\tself.${selfPath}.store.x = held;\n\treturn held;\n}\n`
	);
}

const LOCATIONS = {
	root: { loc: "holder", dir: path.join(BASE, "holder"), reloads: ["path", "base", "full"] },
	mount: { loc: "mnt", dir: MOUNT, reloads: ["path", "id", "base", "full"] }
};

const RUNS = ["none", "partial", "full"];
const KINDS = ["class", "emitter", "view", "accessor"];

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

/**
 * Run `body` outside a run, or inside a scope with the given isolation.
 * @param {object} api - The instance.
 * @param {"none"|"partial"|"full"} run - Where to run.
 * @param {() => Promise<void>} body - The row.
 * @returns {Promise<void>}
 */
async function inRun(api, run, body) {
	if (run === "none") return body();
	return api.slothlet.context.scope({ context: {}, isolation: run, fn: body });
}

/**
 * Reload the way the row says.
 * @param {object} api - The instance.
 * @param {string} loc - The location's api path.
 * @param {"path"|"id"|"base"|"full"} how - The reload.
 * @returns {Promise<void>}
 */
async function reloadBy(api, loc, how) {
	if (how === "path") await api.slothlet.api.reload(loc);
	else if (how === "id") await api.slothlet.api.reload(MOUNT_ID);
	else if (how === "base") await api.slothlet.api.reload();
	else await api.slothlet.reload();
}

describe.each(configs)("a field written through a node reads what the reload loads — $name", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		await new Promise((r) => setTimeout(r, 30));
	});

	describe.each(Object.keys(LOCATIONS))("%s", (place) => {
		const { loc, dir, reloads } = LOCATIONS[place];

		describe.each(reloads)("reloaded by %s", (how) => {
			describe.each(RUNS)("run: %s", (run) => {
				const boot = async () => {
					rmSync(ROOT, { recursive: true, force: true });
					write(path.join(BASE, "holder"), "holder", 10);
					write(MOUNT, "mnt", 10);
					api = await slothlet({ base: BASE, mode, runtime, silent: true });
					if (place === "mount") await api.slothlet.api.add(loc, MOUNT, { moduleID: MOUNT_ID });
				};
				const reloadWith = async (n) => {
					write(dir, loc, n);
					await reloadBy(api, loc, how);
				};

				it.each(KINDS)("%s", async (kind) => {
					await boot();
					await inRun(api, run, async () => {
						if (kind === "class") {
							let i = await api[loc].inst;
							expect(i.count).toBe(10);
							i.count = 5;
							expect(i.dbl).toBe(10);
							await reloadWith(20);
							i = await api[loc].inst;
							expect(i.count).toBe(20);
							expect(i.dbl).toBe(40);
							expect(i.hid).toBe(20);
							i.count = 70;
							expect(i.count).toBe(70);
							expect(i.dbl).toBe(140);
							expect(i.bump()).toBe(21);
							await reloadWith(30);
							i = await api[loc].inst;
							expect(i.count).toBe(30);
							expect(i.dbl).toBe(60);
							expect(i.hid).toBe(30);
							i.count = 1;
							expect(i.dbl).toBe(2);
						} else if (kind === "emitter") {
							let e = await api[loc].emit;
							const seen = [];
							e.on("ping", (v) => seen.push(v));
							e.n = 5;
							e.emit("ping", 1);
							expect(seen).toEqual([1]);
							expect(e.dbl).toBe(10);
							await reloadWith(20);
							e = await api[loc].emit;
							expect(e.n).toBe(20);
							expect(e.dbl).toBe(40);
							expect(e.hid).toBe(20);
							const after = [];
							e.on("ping", (v) => after.push(v));
							e.n = 70;
							expect(e.n).toBe(70);
							expect(e.dbl).toBe(140);
							e.emit("ping", 2);
							expect(after).toEqual([2]);
							expect(e.listenerCount("ping")).toBe(1);
							await reloadWith(30);
							e = await api[loc].emit;
							expect(e.n).toBe(30);
							expect(e.dbl).toBe(60);
							e.n = 1;
							expect(e.dbl).toBe(2);
						} else if (kind === "view") {
							let raw = await api[loc].store.assign();
							expect(api[loc].store.x.n).toBe(10);
							api[loc].store.x.n = 5;
							expect(raw.n).toBe(5);
							expect(api[loc].store.x.dbl).toBe(10);
							await reloadWith(20);
							raw = await api[loc].store.assign();
							expect(api[loc].store.x.n).toBe(20);
							expect(api[loc].store.x.dbl).toBe(40);
							api[loc].store.x.n = 70;
							expect(raw.n).toBe(70);
							expect(api[loc].store.x.dbl).toBe(140);
							await reloadWith(30);
							raw = await api[loc].store.assign();
							expect(api[loc].store.x.n).toBe(30);
							api[loc].store.x.n = 1;
							expect(raw.n).toBe(1);
						} else {
							let i = await api[loc].inst;
							const tri = {
								get() {
									return this.count * 3;
								},
								enumerable: true,
								configurable: true
							};
							Object.defineProperty(i, "tri", tri);
							expect(i.tri).toBe(30);
							await reloadWith(20);
							i = await api[loc].inst;
							expect(typeof Object.getOwnPropertyDescriptor(i, "tri")?.get).toBe("function");
							expect(i.tri).toBe(60);
							i.count = 7;
							expect(i.tri).toBe(21);
							await reloadWith(30);
							i = await api[loc].inst;
							expect(i.tri).toBe(90);
							i.count = 2;
							expect(i.tri).toBe(6);
						}
					});
				});
			});
		});
	});
});
