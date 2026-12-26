/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/registry-test-switch-guarded.test.vitest.mjs
 *	@Date: 2026-12-01T08:16:18-08:00 (1796141778)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:35:46-08:00 (1796142946)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The switch that turns on a host the family table ships off (the `Object.prototype.toString` wrapper) is
 * an internal: the registry's file exports no such function, and the guarded one answers the host only.
 *
 * @description
 * Module code can import any of slothlet's files by URL. If the registry's file exported the switch, a module could turn
 * the `Object.prototype.toString` wrapper on for the whole process from the next install cycle. The switch now reaches
 * the host through `helpers/builtins-join`, guarded like every other internal export: the host uses it, module code is
 * refused (`MODULE_INTERNAL_NOT_IMPORTABLE`), and the registry file's `internals()` answers only the file listed for it.
 * @module tests/vitests/suites/builtins/registry-test-switch-guarded
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import * as registryFile from "#helpers/builtins-registry";
import * as builtinsJoin from "#helpers/builtins-join";

const ROOT = path.join(process.cwd(), "tmp", `registry-test-switch-guarded-${process.pid}`);
const KEY = Symbol.for("registry-test-switch-guarded.exports");
const REFUSED = "MODULE_INTERNAL_NOT_IMPORTABLE";
const NATIVE_OBJECT_TO_STRING = Object.prototype.toString;

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("api/base/base.mjs", ["export function ping() {", '\treturn "pong";', "}"]);
	write("user/user.mjs", [
		"export async function turnOn() {",
		`\tconst handed = globalThis[Symbol.for("registry-test-switch-guarded.exports")];`,
		"\tconst out = {};",
		"\ttry {",
		"\t\tconst registry = await import(handed.registryUrl);",
		'\t\tout.byUrl = typeof registry.enableOffByDefaultHostsForTests === "function" ? "exported" : "absent";',
		'\t\tif (out.byUrl === "exported") registry.enableOffByDefaultHostsForTests(["Object.prototype"]);',
		"\t} catch (error) {",
		"\t\t// Where slothlet's import hooks run, the import itself is refused.",
		"\t\tout.byUrl = error.code ?? error.name;",
		"\t}",
		"\ttry {",
		'\t\thanded.enableOffByDefaultHostsForTests(["Object.prototype"]);',
		'\t\tout.handed = "used";',
		"\t} catch (error) {",
		"\t\tout.handed = error.code ?? error.name;",
		"\t}",
		"\treturn out;",
		"}"
	]);
	globalThis[KEY] = {
		registryUrl: pathToFileURL(path.join(process.cwd(), "src", "lib", "helpers", "builtins-registry.mjs")).href,
		enableOffByDefaultHostsForTests: builtinsJoin.enableOffByDefaultHostsForTests
	};
});

afterAll(() => {
	delete globalThis[KEY];
	rmSync(ROOT, { recursive: true, force: true });
});

describe("builtins > the off-by-default host switch is internal", () => {
	it("the registry's file exports no switch", () => {
		expect(registryFile.enableOffByDefaultHostsForTests).toBeUndefined();
	});

	it("the host uses the guarded switch", () => {
		expect(typeof builtinsJoin.enableOffByDefaultHostsForTests).toBe("function");
		expect(() => builtinsJoin.enableOffByDefaultHostsForTests([])).not.toThrow();
	});

	it("the registry file's internals() answers only builtins-join, and only once", () => {
		expect(typeof registryFile.internals).toBe("function");
		expect(() => registryFile.internals("lib/helpers/not-listed")).toThrow();
		// builtins-join took them when slothlet loaded.
		expect(() => registryFile.internals("lib/helpers/builtins-join")).toThrow();
	});

	it("module code can't turn the Object.prototype.toString wrapper on, by URL or when handed the switch", async () => {
		const api = await slothlet({ base: path.join(ROOT, "api"), silent: true });
		let out;
		try {
			await api.slothlet.api.add("user", path.join(ROOT, "user"), { id: "user" });
			out = await api.user.turnOn();
		} finally {
			await api.shutdown();
		}
		expect(["absent", REFUSED]).toContain(out.byUrl);
		expect(out.handed).toBe(REFUSED);
		// A whole new cycle: the wrapper stays off.
		const next = await slothlet({ base: path.join(ROOT, "api"), silent: true });
		try {
			expect(Object.prototype.toString).toBe(NATIVE_OBJECT_TO_STRING);
		} finally {
			await next.shutdown();
		}
	});
});
