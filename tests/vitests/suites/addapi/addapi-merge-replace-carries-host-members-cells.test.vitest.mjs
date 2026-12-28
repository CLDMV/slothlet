/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-merge-replace-carries-host-members-cells.test.vitest.mjs
 *	@Date: 2026-12-28T00:00:00-08:00 (1798444800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T04:41:34-08:00 (1798461694)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What stands at a member of a node carrying a host object's members after a reload (#1732).
 *
 * @description
 * The host writes an object onto `tree.slot`, then a module brings a function onto it with a `merge-replace`
 * add, from memory, from a file, from a folder, from a file with a named export, or one level down. Per
 * member: a change made at runtime against the state the node was built with is kept, a delete too;
 * anything else comes from what the module or the host's object brings. Per node: the function that
 * stands is the one of the module whose add put it there, whatever another add or reload did since.
 *
 * @module tests/vitests/suites/addapi/addapi-merge-replace-carries-host-members-cells
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

let root = null;

beforeAll(() => {
	root = makeTestTmpDirSync("addapi-merge-replace-carries-host-members-cells");
});

afterAll(() => {
	if (root) rmSync(root, { recursive: true, force: true });
});

/** What one test mounts and inspects. */
let api = null;

/**
 * The ways the incoming function comes in: in memory, a file, a folder holding the file beside another one,
 * a file with a named export beside its default, and in memory one level down.
 */
const WAYS = ["memory", "file", "folder", "composed", "down"];

/** The ways that have a file to edit. */
const FILE_WAYS = ["file", "folder", "composed"];

/** Rules that allow everything, for the rows that need a run with a tree of its own. */
const ALLOW_ALL = { policy: "deny", rules: [{ caller: "**", target: "**", effect: "allow" }] };

/**
 * The text of the incoming module's file: its default answers `text`, and it brings `m` (and `x`, when given).
 * @param {string} way - One of the file ways.
 * @param {object} [content] - What the file holds.
 * @returns {string} The file's source.
 */
function incomingFile(way, { text = "F1", m = "1", x } = {}) {
	const extra = x === undefined ? "" : `, x: ${x}`;
	if (way === "composed") {
		return `export default function slot() {\n\treturn "${text}";\n}\nexport const m = "${m}";\n${x === undefined ? "" : `export const x = ${x};\n`}`;
	}
	return `export default Object.assign(function slot() {\n\treturn "${text}";\n}, { m: "${m}"${extra} });\n`;
}

/** A data member holding `undefined` as a plain write leaves it, less what `attributes` turns off. */
const undefinedWith = (attributes) => ({ value: undefined, writable: true, enumerable: true, configurable: true, ...attributes });

/** Definitions of a member that answer `undefined` and are not what a plain write leaves. */
const DEFINITIONS = {
	"a read-only undefined": undefinedWith({ writable: false }),
	"a hidden undefined": undefinedWith({ enumerable: false }),
	"a non-configurable undefined": undefinedWith({ configurable: false }),
	"a fixed undefined": undefinedWith({ writable: false, configurable: false }),
	"an undefined with all three off": undefinedWith({ writable: false, enumerable: false, configurable: false }),
	"a getter answering undefined": { get: () => undefined, enumerable: true, configurable: true }
};

/** Counts the fixtures written, so each row edits files of its own. */
let fixtures = 0;

// The hook settings change nothing these rows ask about: eager and lazy, async and live.
for (const { config, name } of getMatrixConfigs().filter((entry) => !entry.name.includes("HOOKS"))) {
	describe(`what stands at a member of a carried node after a reload (#1732) - ${name}`, () => {
		/** The folder the incoming module's file lies in, for the row that runs. */
		let mount = null;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		/**
		 * Write a fresh base, write the host's object onto `tree.slot`, and bring the incoming function over it.
		 * @param {string} way - One of `WAYS`.
		 * @param {object} [options] - What differs from the usual start.
		 * @param {object} [options.obj] - The host's object.
		 * @param {boolean} [options.own] - Whether `tree.slot` is a module's function before the host writes.
		 * @param {object} [options.permissions] - Permission settings for the instance.
		 * @returns {Promise<object>} The host's object.
		 */
		async function mounted(way, { obj = { x: 1, y: 2 }, own = false, permissions } = {}) {
			const dir = path.join(root, `cells-${fixtures++}`);
			const base = path.join(dir, "api");
			mount = path.join(dir, "mount");
			mkdirSync(path.join(base, "tree"), { recursive: true });
			mkdirSync(mount, { recursive: true });
			writeFileSync(path.join(base, "tree", "other.mjs"), 'export function o() {\n\treturn "o";\n}\n');
			if (own) writeFileSync(path.join(base, "tree", "slot.mjs"), 'export default function slot() {\n\treturn "M0";\n}\n');
			writeFileSync(
				path.join(base, "w.mjs"),
				'import { self } from "@cldmv/slothlet/runtime";\nexport function drop(key) {\n\treturn delete self.tree.slot[key];\n}\n'
			);
			if (FILE_WAYS.includes(way)) {
				writeFileSync(path.join(mount, "slot.mjs"), incomingFile(way));
				if (way === "folder") writeFileSync(path.join(mount, "aux.mjs"), 'export function aux() {\n\treturn "aux";\n}\n');
			}
			api = await slothlet({
				...config,
				base,
				silent: true,
				...(permissions ? { permissions } : {}),
				api: {
					...config.api,
					collision: { mode: { initial: "merge", api: "merge-replace" }, override: true },
					mutations: { add: true, remove: true, reload: true }
				}
			});
			await api.tree.other.o();
			api.tree.slot = obj;
			const options = { id: "F", collision: { mode: "merge-replace" } };
			const fn = Object.assign(
				function slot() {
					return "F1";
				},
				{ m: "1" }
			);
			if (way === "memory") await api.slothlet.api.add("tree.slot", { default: fn }, options);
			else if (way === "down") await api.slothlet.api.add("tree", { exports: { slot: fn } }, options);
			else await api.slothlet.api.add("tree.slot", way === "folder" ? mount : path.join(mount, "slot.mjs"), options);
			return obj;
		}

		/**
		 * Edit the incoming module's file.
		 * @param {string} way - One of the file ways.
		 * @param {object} content - What the file holds now.
		 * @returns {void}
		 */
		const edit = (way, content) => writeFileSync(path.join(mount, "slot.mjs"), incomingFile(way, content));

		/**
		 * Make the reloads named: `full` reloads everything, any other target goes to `api.reload`.
		 * @param {...string} targets - The reloads, in order.
		 * @returns {Promise<void>}
		 */
		async function reloads(...targets) {
			for (const target of targets) {
				if (target === "full") await api.slothlet.reload();
				else await api.slothlet.api.reload(target);
			}
		}

		/**
		 * Add another function: at the node, or one level up.
		 * @param {string} mode - The add's collision mode.
		 * @param {string} [at="node"] - `node` or `parent`.
		 * @returns {Promise<void>}
		 */
		async function later(mode, at = "node") {
			const fn = function slot() {
				return "C1";
			};
			const options = { id: "C", collision: { mode } };
			if (at === "node") await api.slothlet.api.add("tree.slot", { default: fn }, options);
			else await api.slothlet.api.add("tree", { exports: { slot: fn } }, options);
		}

		/** What the node answers: the function, and the members `x`, `y` and `z`. */
		const cells = () => [api.tree.slot(), api.tree.slot.x, api.tree.slot.y, api.tree.slot.z];

		describe.each(WAYS)("%s", (way) => {
			it.each(["parent", "node"].flatMap((at) => ["tree.slot", "C", "tree"].map((target) => [at, target])))(
				"a function merged in at the %s does not take the slot on reload(%s)",
				async (at, target) => {
					await mounted(way);
					await later("merge", at);
					let expected = "F1";
					if (FILE_WAYS.includes(way)) {
						expected = "F2";
						edit(way, { text: "F2" });
						await reloads("F");
						expect(api.tree.slot()).toBe(expected);
					}
					await reloads(target);
					expect(api.tree.slot()).toBe(expected);
					await reloads("F", target);
					expect(api.tree.slot()).toBe(expected);
				}
			);

			it.each(["x", "y"].flatMap((key) => ["the host", "a module"].map((writer) => [key, writer])))(
				"a delete of %s by %s stays on a reload",
				async (key, writer) => {
					await mounted(way);
					if (writer === "a module") expect(api.tree.slot[key]).toBeDefined();
					if (writer === "a module") await api.w.drop(key);
					else delete api.tree.slot[key];
					const kept = key === "x" ? "y" : "x";
					for (const targets of [["F"], ["F"], ["tree.slot"]]) {
						await reloads(...targets);
						expect(api.tree.slot[key]).toBeUndefined();
						expect(key in api.tree.slot).toBe(false);
						expect(api.tree.slot[kept]).toBe(kept === "x" ? 1 : 2);
					}
				}
			);

			it.each([
				["no reload", [], []],
				["reload(F) before", ["F"], []],
				["a path reload before", ["tree.slot"], []],
				["reload(F) while it stands", [], ["F"]],
				["a path reload while it stands", [], ["tree.slot"]],
				["its own reload while it stands", [], ["C"]]
			])("writes come back when a replace add is removed, with %s", async (_label, before, during) => {
				await mounted(way);
				api.tree.slot.x = 5;
				api.tree.slot.z = 9;
				await reloads(...before);
				await later("replace");
				await reloads(...during);
				await api.slothlet.api.remove("C");
				expect(cells()).toEqual(["F1", 5, 2, 9]);
				await reloads("F", "F");
				expect(cells()).toEqual(["F1", 5, 2, 9]);
				await later("replace");
				await api.slothlet.api.remove("C");
				expect(cells()).toEqual(["F1", 5, 2, 9]);
			});

			it("a delete stays when a replace add is removed", async () => {
				await mounted(way);
				delete api.tree.slot.x;
				await reloads("F");
				await later("replace");
				await api.slothlet.api.remove("C");
				expect(cells()).toEqual(["F1", undefined, 2, undefined]);
			});

			it.each(["a getter", "a defined value", "a plain write"].flatMap((kind) => ["F", "tree.slot"].map((target) => [kind, target])))(
				"over an empty object, %s stays on reload(%s)",
				async (kind, target) => {
					await mounted(way, { obj: {} });
					if (kind === "a getter") {
						Object.defineProperty(api.tree.slot, "x", { get: () => 55, enumerable: true, configurable: true });
					} else if (kind === "a defined value") {
						Object.defineProperty(api.tree.slot, "x", { value: 55, writable: true, enumerable: true, configurable: true });
					} else api.tree.slot.x = 55;
					await reloads(target);
					expect(api.tree.slot.x).toBe(55);
					await reloads(target);
					expect(api.tree.slot.x).toBe(55);
				}
			);

			it.each(["x", "y"])("%s written as it reads follows the host's object on reload(F)", async (key) => {
				const obj = await mounted(way);
				const read = api.tree.slot[key];
				api.tree.slot[key] = read;
				obj[key] = 7;
				await reloads("F");
				expect(api.tree.slot[key]).toBe(7);
			});

			it.each(
				[["full", "tree.slot"], ["tree.slot", "tree.slot"], ["full", "full", "tree.slot"], ["full"], ["tree.slot"]].map((o) => [
					o.join(" then "),
					o
				])
			)("over a module's function and then the host's object, %s keeps the incoming function", async (_label, order) => {
				await mounted(way, { own: true, obj: { x: 1 } });
				await reloads(...order);
				expect(api.tree.slot()).toBe("F1");
				expect(api.tree.slot.x).toBe(1);
			});

			it.each(["a getter", "a delete"])("in a run with a tree of its own, %s stays on a reload made there", async (kind) => {
				await mounted(way, { permissions: ALLOW_ALL });
				await api.slothlet.context.run.self({}, async (view) => {
					await api.slothlet.api.add("runOwn", { exports: { r: 1 } }, { id: "runOwn" });
					if (kind === "a getter") {
						Object.defineProperty(view.tree.slot, "x", { get: () => 55, enumerable: true, configurable: true });
					} else delete view.tree.slot.x;
					await view.slothlet.api.reload("F");
					expect(view.tree.slot.x).toBe(kind === "a getter" ? 55 : undefined);
					expect(view.tree.slot.y).toBe(2);
				});
				expect(api.tree.slot.x).toBe(1);
				expect(api.tree.slot.y).toBe(2);
			});
		});

		describe.each(FILE_WAYS)("%s, edited", (way) => {
			it.each(["F", "tree.slot", "tree"])("m written as it reads follows the file on reload(%s)", async (target) => {
				await mounted(way);
				const read = api.tree.slot.m;
				api.tree.slot.m = read;
				edit(way, { m: "7" });
				await reloads(target);
				expect(api.tree.slot.m).toBe("7");
			});

			it("m set to another value and back follows the file", async () => {
				await mounted(way);
				api.tree.slot.m = "5";
				api.tree.slot.m = "1";
				edit(way, { m: "7" });
				await reloads("F");
				expect(api.tree.slot.m).toBe("7");
			});

			it.each(["the instance", "a run with a tree of its own"])("a delete of m made by %s stays", async (by) => {
				await mounted(way, { permissions: ALLOW_ALL });
				if (by === "the instance") {
					delete api.tree.slot.m;
					edit(way, { m: "7" });
					await reloads("F");
					expect(api.tree.slot.m).toBeUndefined();
					return;
				}
				await api.slothlet.context.run.self({}, async (view) => {
					await api.slothlet.api.add("runOwn", { exports: { r: 1 } }, { id: "runOwn" });
					delete view.tree.slot.m;
					edit(way, { m: "7" });
					await view.slothlet.api.reload("F");
					expect(view.tree.slot.m).toBeUndefined();
				});
			});

			it.each(
				[{ k: 1 }, {}].flatMap((obj) =>
					["an assignment", "a definition"].flatMap((op) => ["F", "tree.slot"].map((target) => [op, JSON.stringify(obj), target]))
				)
			)("%s of an absent x over %s: the value the file brings stands after reload(%s)", async (op, obj, target) => {
				await mounted(way, { obj: JSON.parse(obj) });
				const read = api.tree.slot.x;
				if (op === "an assignment") api.tree.slot.x = read;
				else Object.defineProperty(api.tree.slot, "x", { value: undefined, writable: true, enumerable: true, configurable: true });
				edit(way, { x: 7 });
				await reloads(target);
				expect(api.tree.slot.x).toBe(7);
			});

			it.each(
				[{ k: 1 }, {}].flatMap((obj) =>
					Object.keys(DEFINITIONS).flatMap((kind) => ["F", "tree.slot", "full"].map((target) => [kind, JSON.stringify(obj), target]))
				)
			)("%s on %s stands after %s", async (kind, obj, target) => {
				await mounted(way, { obj: JSON.parse(obj) });
				const definition = DEFINITIONS[kind];
				Object.defineProperty(api.tree.slot, "x", definition);
				edit(way, { x: 7 });
				await reloads(target);
				expect("x" in api.tree.slot).toBe(true);
				expect(api.tree.slot.x).toBeUndefined();
				const held = Object.getOwnPropertyDescriptor(api.tree.slot, "x");
				expect("get" in held).toBe("get" in definition);
				if (!("get" in definition)) expect(held).toEqual(definition);
			});

			it.each([undefined, 5])("a full reload brings the edited function, with x written as %s", async (written) => {
				await mounted(way, { obj: { x: 1 } });
				if (written !== undefined) api.tree.slot.x = written;
				edit(way, { text: "F2", m: "2" });
				await reloads("full");
				expect(api.tree.slot()).toBe("F2");
				expect(api.tree.slot.m).toBe("2");
				expect(api.tree.slot.x).toBe(written ?? 1);
			});
		});
	});
}
