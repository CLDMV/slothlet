/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/prototype-fast-properties.test.vitest.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:53-08:00 (1797751433)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The built-in prototypes keep their fast properties while slothlet runs: importing slothlet reads every
 * own member off the prototypes it captures, and one engine-installed member read the wrong way takes a whole prototype
 * to dictionary mode (`Date.prototype.toTemporalInstant` is a lazy accessor on V8 14 and newer: the first read of its
 * value or its descriptor installs the function and takes `Date.prototype` to dictionary mode, where 3M `getTime` calls
 * cost ten times what they cost in fast mode).
 *
 * @description
 * A child process of its own runs with `--allow-natives-syntax`, because `%HasFastProperties` is the only honest read
 * of the mode: everything observable from plain JavaScript (own names, descriptors, attribute order) is identical in
 * both. It reports the mode of the standard built-in prototypes at four checkpoints — before slothlet loads, after it
 * loads, while an instance is up with the brand wrappers installed, and after the instance shuts down. The plain-JS
 * answer is: fast before slothlet loads and after it loads, and fast at the two running checkpoints for every prototype
 * the brand patches' own cycle leaves fast (`String.prototype`, `Number.prototype` and `Boolean.prototype` are not
 * among them — see `FAST_WHILE_RUNNING`).
 *
 * @module tests/vitests/suites/builtins/prototype-fast-properties
 */

import { describe, it, expect, beforeAll } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const BASE = path.resolve(ROOT, "api_tests/api_test_run_host_builtin_writes/api");

/** The standard built-in prototypes the captures sweep, the error subclass included. */
const NAMES = [
	"Object",
	"Function",
	"Array",
	"String",
	"Number",
	"Boolean",
	"Symbol",
	"BigInt",
	"Map",
	"Set",
	"WeakMap",
	"WeakSet",
	"Promise",
	"RegExp",
	"Error",
	"TypeError",
	"Date"
];

/**
 * The prototypes held to fast mode while an instance is up and after it shuts down, held to what the brand patches'
 * own install and uninstall leave them at. The registry runs its toFastProperties construct on every prototype it
 * redefines, and on V8 14 and newer that construct takes an already-fast `String.prototype`, `Number.prototype` and
 * `Boolean.prototype` to dictionary mode (it is what takes `Date.prototype` back out), so those three are out of these
 * two checkpoints until the registry's own cycle is held to them as well.
 * @type {string[]}
 */
const FAST_WHILE_RUNNING = NAMES.filter((name) => name !== "String" && name !== "Number" && name !== "Boolean");

/** The fast-mode answer every prototype is held to at the checkpoints it is checked at. */
const ALL_FAST = Object.fromEntries(NAMES.map((name) => [name, true]));

/** What a checkpoint's snapshot holds for the names it is checked on. */
const checked = (snapshot, names) => Object.fromEntries(names.map((name) => [name, snapshot[name]]));

/**
 * The child: report the mode at each checkpoint, then print one RESULT line.
 * @type {string}
 */
const CHILD = `
	const names = ${JSON.stringify(NAMES)};
	const snapshot = () => {
		const out = {};
		for (const name of names) out[name] = %HasFastProperties(globalThis[name].prototype);
		return out;
	};
	const result = { before: snapshot() };
	const { default: slothlet } = await import("@cldmv/slothlet");
	result.afterImport = snapshot();
	const nativeGetTime = Date.prototype.getTime;
	const api = await slothlet({ base: ${JSON.stringify(BASE)}, mode: "eager", runtime: "async", silent: true });
	await api.data.state();
	result.whileUp = snapshot();
	result.wrappedWhileUp = Date.prototype.getTime !== nativeGetTime;
	await api.slothlet.shutdown();
	result.afterShutdown = snapshot();
	process.stdout.write("RESULT " + JSON.stringify(result) + "\\n");
`;

let result;

beforeAll(() => {
	const child = spawnSync(process.execPath, ["--allow-natives-syntax", "--conditions=slothlet-dev", "--input-type=module", "-e", CHILD], {
		cwd: ROOT,
		encoding: "utf8",
		timeout: 240000
	});
	const line = String(child.stdout)
		.split("\n")
		.find((text) => text.startsWith("RESULT "));
	if (!line) throw new Error(`no result: ${child.stderr}`);
	result = JSON.parse(line.slice("RESULT ".length));
});

describe("the built-in prototypes keep their fast properties", () => {
	it("before slothlet loads", () => {
		expect(result.before).toEqual(ALL_FAST);
	});

	it("after slothlet loads", () => {
		expect(result.afterImport).toEqual(ALL_FAST);
	});

	it("while an instance is up and the brand wrappers are installed", () => {
		expect(result.wrappedWhileUp).toBe(true);
		expect(checked(result.whileUp, FAST_WHILE_RUNNING)).toEqual(Object.fromEntries(FAST_WHILE_RUNNING.map((name) => [name, true])));
	});

	it("after the instance shuts down", () => {
		expect(checked(result.afterShutdown, FAST_WHILE_RUNNING)).toEqual(Object.fromEntries(FAST_WHILE_RUNNING.map((name) => [name, true])));
	});
});
