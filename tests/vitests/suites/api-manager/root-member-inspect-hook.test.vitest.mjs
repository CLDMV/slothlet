/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/root-member-inspect-hook.test.vitest.mjs
 *	@Date: 2026-12-11T02:00:00-08:00 (1796983200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T18:56:43-08:00 (1797044203)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member written onto the api root keeps the `util.inspect.custom` hook its value
 * holds (#1285). An object written onto the root is held as a node, whose members the build adopts —
 * the hook included — but the node's inspect surface answered the framework's own display hook for
 * every ask, so `util.inspect(api.o2)` printed the string-keyed members and never ran the written
 * hook, where plain JS gives the hook's answer and the same write into a loaded node's data object
 * already kept it. The node's own hook decides, for the read, the description and the display; the
 * framework's display hook answers only where the value holds none.
 */

import util from "node:util";
import path from "node:path";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/**
 * A fresh instance base: one module giving the api a `ns.data` object node, so the working shape —
 * the same object written into a loaded node's data — has a home beside the root write.
 * @param {string} dir - The base directory to write.
 * @returns {Promise<string>} The base path.
 */
async function writeBase(dir) {
	await mkdir(path.join(dir, "ns"), { recursive: true });
	await writeFile(path.join(dir, "ns", "data.mjs"), "export default {\n\tkeep: 1\n};\n", "utf8");
	return dir;
}

describe.each(getMatrixConfigs({}))("a member written onto the api root (#1285) > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "root-member-inspect-hook", `${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("a hook the written object holds under util.inspect.custom decides how it prints", () => {
		api.o2 = { [util.inspect.custom]: () => "Y" };
		expect(util.inspect(api.o2)).toBe("Y");
	});

	it("the written hook is handed out as the node's own member and runs as it", () => {
		api.o2 = { [util.inspect.custom]: () => "Y" };
		const hook = api.o2[util.inspect.custom];
		expect(typeof hook).toBe("function");
		expect(hook()).toBe("Y");
	});

	it("the written hook's description is the value's own, as plain JS describes it", () => {
		api.o2 = { [util.inspect.custom]: () => "Y" };
		const descriptor = Object.getOwnPropertyDescriptor(api.o2, util.inspect.custom);
		expect(typeof descriptor?.value).toBe("function");
		expect(descriptor.enumerable).toBe(true);
		expect(descriptor.writable).toBe(true);
	});

	it("the hook decides beside the object's string members, as plain JS answers it", () => {
		api.o2 = { a: 1, [util.inspect.custom]: () => "Y" };
		expect(util.inspect(api.o2)).toBe("Y");
	});

	it("a member that is not a function under the symbol is listed, and no display hook stands in for it", () => {
		api.o3 = { [util.inspect.custom]: 42, b: 1 };
		expect(util.inspect(api.o3)).toBe(util.inspect({ [util.inspect.custom]: 42, b: 1 }));
	});

	it("a hook written onto the node after the write decides how it prints, as plain JS answers it", () => {
		api.o2 = { a: 1 };
		api.o2[util.inspect.custom] = () => "Y";
		expect(util.inspect(api.o2)).toBe("Y");
	});

	it("a hook a prototype set on the written object supplies decides how it prints, as plain JS answers it", () => {
		const proto = { [util.inspect.custom]: () => "P" };
		const plain = Object.setPrototypeOf({ a: 1 }, proto);
		api.o2 = { a: 1 };
		Object.setPrototypeOf(api.o2, proto);
		expect(util.inspect(api.o2)).toBe(util.inspect(plain));
		expect(util.inspect(api.o2)).toBe("P");
	});

	it.each([
		["frozen", Object.freeze],
		["sealed", Object.seal],
		["made non-extensible", Object.preventExtensions]
	])("the written object %s still prints as its hook answers, as plain JS does", (_label, close) => {
		const plain = close({ a: 1, [util.inspect.custom]: () => "Y" });
		api.o2 = { a: 1, [util.inspect.custom]: () => "Y" };
		close(api.o2);
		expect(util.inspect(api.o2)).toBe(util.inspect(plain));
		expect(util.inspect(api.o2)).toBe("Y");
	});

	it("the same object written into a loaded node's data keeps its hook, as it did before", async () => {
		await api.ns.data;
		api.ns.data.o = { [util.inspect.custom]: () => "X" };
		expect(util.inspect(api.ns.data.o)).toBe("X");
	});
});
