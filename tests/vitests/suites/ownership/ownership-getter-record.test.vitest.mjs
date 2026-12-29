/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/ownership-getter-record.test.vitest.mjs
 *	@Date: 2026-12-28T12:50:09-08:00 (1798491009)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T17:01:24-08:00 (1798506084)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The getter record (#2196 step 2): what the ownership record holds for an accessor, and what a
 * removal or a reload does with it. The design's rows 8 to 17 and its two guards; every row eager and lazy,
 * removals by path and by id. The record must hold a member's accessor as the module's own build holds it, a
 * removal puts the standing module's accessor back, and a reload copies descriptors instead of reading members.
 * @module tests/vitests/suites/ownership/ownership-getter-record
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { suppressSlothletDebugOutput } from "../../setup/vitest-helper.mjs";

const ROOT = path.join(process.cwd(), "tmp", "2196-getter-record");
let seq = 0;

/**
 * The box one module's files hold at shared/box.mjs, for a module name and a build version. A getter named on
 * the object the file defaults is the member the record keeps: `same` answers "same-" and the module's build,
 * `ageta` answers "g" and the `aoa` member it reads on the node it was adopted onto.
 * @param {string} name - The module name.
 * @param {number} version - The build version.
 * @param {string[]} parts - Which members the box holds: "plain", "same", "aget".
 * @returns {Object<string, string>} The files.
 */
const boxFiles = (name, version, parts) => {
	const members = [];
	if (parts.includes("plain")) members.push(`plain: "${name}${version}"`);
	if (parts.includes("aoa")) members.push(`aoa: "${name}${version}"`);
	if (parts.includes("same")) members.push(`get same() { return "same-${name}${version}"; }`);
	if (parts.includes("aget"))
		members.push(`get aget() { globalThis.__getterRecordRuns = (globalThis.__getterRecordRuns ?? 0) + 1; return "g" + this.aoa; }`);
	return {
		"shared/box.mjs": `const box = {\n\t${members.join(",\n\t")}\n};\nexport default box;\n`
	};
};

/** A module whose only member is the shared box: `shape` picks the box's members. */
const boxShape = (parts) => (name, version) => boxFiles(name, version, parts);

/** The files of each module shape, for a module name and a version. */
const SHAPES = {
	boxall: boxShape(["plain", "same"]),
	boxplain: boxShape(["plain"]),
	boxaget: boxShape(["plain", "aoa", "aget"]),
	boxsame: boxShape(["plain", "same"]),
	boxsameonly: boxShape(["same"]),
	boxnogetter: boxShape(["plain"]),
	leaf: (name, version) => ({
		"shared/box.mjs": `const box = { plain: "${name}${version}", get same() { return "same-${name}${version}"; } };\nexport default box;\n`,
		"x.mjs": `export const x = () => "${name}-x${version}";\n`
	}),
	callable: (name, version) => ({
		"main.mjs": `export default () => "${name}-fn${version}";\n`,
		"shared/box.mjs": `const box = { plain: "${name}${version}" };\nexport default box;\n`
	})
};

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each([["eager"], ["lazy"]])("the getter record around a removal and a reload (%s)", (mode) => {
	let api;
	let dir;
	let restoreDebugOutput;

	const write = (name, shape, version) => {
		for (const [file, body] of Object.entries(SHAPES[shape](name, version))) {
			const target = path.join(dir, name, file);
			mkdirSync(path.dirname(target), { recursive: true });
			writeFileSync(target, body);
		}
	};
	const add = (apiPath, name, collision) =>
		api.slothlet.api.add(apiPath, path.join(dir, name), { id: name, ...(collision ? { collision: { mode: collision } } : {}) });
	const ownerOf = (apiPath) => resolveWrapper(api.core).____slothlet.handlers.ownership.getCurrentOwner(apiPath)?.moduleID ?? null;
	const read = async (apiPath) => {
		let value = api;
		for (const key of apiPath.split(".")) value = await value?.[key];
		return value;
	};
	// The box's raw node, for descriptor assertions that must not run a getter.
	const rawBox = async () => resolveWrapper(await read("h.shared.box"));
	const isAccessor = async (key) => {
		const descriptor = Reflect.getOwnPropertyDescriptor(await rawBox(), key);
		return descriptor !== undefined && !("value" in descriptor);
	};

	beforeEach(async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		globalThis.__getterRecordRuns = 0;
		dir = path.join(ROOT, `${mode}-${++seq}`);
		mkdirSync(path.join(dir, "base", "core"), { recursive: true });
		writeFileSync(path.join(dir, "base", "core", "alpha.mjs"), 'export const alpha = () => "base";\n');
		api = await slothlet({ base: path.join(dir, "base"), mode, runtime: "async", silent: true, api: { collision: { override: true } } });
	});

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
	});

	// Row 8. A merge-replace module's getter goes with the module: removing it puts the earlier module's getter
	// back, still an accessor, still a's.
	it.each([["path"], ["id"]])("remove(%s) of a merge-replace module puts the earlier module's getter back", async (way) => {
		write("a", "boxall", 1);
		write("b", "boxall", 1);
		await add("h", "a");
		await add("h", "b", "merge-replace");

		if (way === "path") await api.slothlet.api.remove("h");
		else await api.slothlet.api.remove("b");

		expect(await (await read("h.shared.box")).same).toBe("same-a1");
		expect(await isAccessor("same")).toBe(true);
		expect(ownerOf("h.shared.box")).toBe("a");
	});

	// Row 9. A merge module that holds no getter does not take the getter conflict's answer with it when it goes:
	// removing c leaves the getter the merge decided on, a's.
	it.each([["path"], ["id"]])("remove(%s) of a merge module without a getter leaves the earlier getter standing", async (way) => {
		write("a", "boxall", 1);
		write("b", "boxall", 1);
		write("c", "boxnogetter", 1);
		await add("h", "a");
		await add("h", "b", "merge");
		await add("h", "c", "merge");

		if (way === "path") await api.slothlet.api.remove("h");
		else await api.slothlet.api.remove("c");

		expect(await (await read("h.shared.box")).same).toBe("same-a1");
	});

	// Row 10. A reload of one merge module does not disturb the other's plain member.
	it("a reload of a merge module leaves the other module's plain member standing", async () => {
		write("a", "boxplain", 1);
		write("b", "boxplain", 1);
		await add("h", "a");
		await add("h", "b", "merge");
		await api.slothlet.api.reload("b");

		expect(await read("h.shared.box.plain")).toBe("a1");
	});

	// Row 11. A replace parks the earlier module's getter; removing the replacer puts it back, reading the
	// restored member.
	it.each([["path"], ["id"]])("remove(%s) of a replacing module puts the earlier module's reading getter back", async (way) => {
		write("a", "boxaget", 1);
		write("b", "boxplain", 1);
		write("c", "boxplain", 1);
		await add("h", "a");
		await add("h", "b", "replace");
		await add("h", "c", "merge");

		if (way === "path") await api.slothlet.api.remove("h");
		else await api.slothlet.api.remove("b");

		expect(await (await read("h.shared.box")).aget).toBe("ga1");
		expect(await isAccessor("aget")).toBe(true);
	});

	// Row 12. A reload runs no getter: the getter's count is unchanged after the reload, the standing module's
	// getter answers, and a runtime write on the box reads back through the earlier module's getter.
	it("a reload runs no getter and keeps the earlier module's reading getter on the box", async () => {
		write("a", "boxaget", 1);
		write("b", "boxsame", 1);
		await add("h", "a");
		await add("h", "b", "merge-replace");
		write("b", "boxsame", 2);
		await api.slothlet.api.reload("h");

		expect(globalThis.__getterRecordRuns).toBe(0);
		expect(await (await read("h.shared.box")).same).toBe("same-b2");

		const box = await read("h.shared.box");
		box.aoa = "W";
		expect(await (await read("h.shared.box")).aget).toBe("gW");
	});

	// Row 13. A removal and a reload around getter modules: no error, the standing module's callable and getter.
	it("a reload after a removal keeps the module the removal brought back, with its getter", async () => {
		write("a", "leaf", 1);
		write("b", "leaf", 1);
		write("c", "leaf", 1);
		await add("h", "a");
		await add("h", "b", "merge-replace");
		await add("h", "c", "merge-replace");
		await api.slothlet.api.remove("b");
		write("c", "leaf", 2);
		await api.slothlet.api.reload("h");

		expect(await (await read("h.x"))()).toBe("c-x2");
		expect(await (await read("h.shared.box")).same).toBe("same-c2");
	});

	// Row 14. A rebuild that drops a member takes the member off; removing the module puts the earlier one back.
	it("a reload whose files drop a member takes it off, and the removal puts the earlier one back", async () => {
		write("a", "boxall", 1);
		write("b", "boxall", 1);
		await add("h", "a");
		await add("h", "b", "replace");
		write("b", "boxsameonly", 2);
		await api.slothlet.api.reload("b");

		expect(await read("h.shared.box.plain")).toBe(undefined);

		await api.slothlet.api.remove("b");
		expect(await read("h.shared.box.plain")).toBe("a1");
	});

	// Row 15. A module mounted twice: a reload at one mount leaves the other mount's members unchanged.
	it("a reload at one mount of a module mounted twice leaves the other mount unchanged", async () => {
		write("a", "boxall", 1);
		await add("h", "a");
		await add("h.sub", "a");
		await api.slothlet.api.reload("h");

		expect(await read("h.sub.shared.box.plain")).toBe("a1");
		expect(await (await read("h.sub.shared.box")).same).toBe("same-a1");
	});

	// Row 16. A runtime write over an export the new files drop stays, by path, by id and on a full reload.
	it.each([["path"], ["id"], ["full"]])("a runtime write over a dropped export stays on a reload by %s", async (way) => {
		write("a", "boxplain", 1);
		await add("h", "a");
		const box = await read("h.shared.box");
		box.plain = "W";

		write("a", "boxsame", 2);
		if (way === "path") await api.slothlet.api.reload("h");
		else if (way === "id") await api.slothlet.api.reload("a");
		else await api.slothlet.reload();

		expect(await read("h.shared.box.plain")).toBe("W");
	});

	// Row 17. The reloaded module's getter is gone from its files (deleted, or a plain function now): the member
	// is off after the reload, and the removal puts the earlier module's back.
	it.each([
		["deleted", "boxplain"],
		["function", "boxfn"]
	])("a reload whose files lose the getter (%s) takes it off, and the removal puts the earlier one back", async (variant, shape) => {
		write("a", "boxall", 1);
		write("b", "boxall", 1);
		await add("h", "a");
		await add("h", "b", "replace");
		write("b", shape, 2);
		await api.slothlet.api.reload("b");

		if (variant === "deleted") expect(await read("h.shared.box.same")).toBe(undefined);
		else expect(await (await read("h.shared.box")).same).toBe("fn-b2");

		await api.slothlet.api.remove("b");
		expect(await (await read("h.shared.box")).same).toBe("same-a1");
	});

	// Guard. A default-function module merged over a getter module: the getter goes with its module when the
	// module is removed, and the function module's box is what stands.
	it("removing a getter module merged under a function module takes the getter with it", async () => {
		write("a", "boxaget", 1);
		write("b", "callable", 1);
		await add("h", "a");
		await add("h", "b", "merge");
		await api.slothlet.api.reload("a");
		await api.slothlet.api.remove("a");

		expect(await read("h.shared.box.aget")).toBe(undefined);
	});
});

// A plain-function box variant for row 17's second half, defined beside the describe so the SHAPES map stays
// uniform: the getter became a plain function member.
SHAPES.boxfn = (name, version) => ({
	"shared/box.mjs": `const box = { plain: "${name}${version}", same: () => "fn-${name}${version}" };\nexport default box;\n`
});
