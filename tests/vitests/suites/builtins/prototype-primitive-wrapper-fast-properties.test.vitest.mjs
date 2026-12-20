/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/prototype-primitive-wrapper-fast-properties.test.vitest.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:54-08:00 (1797751434)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `String.prototype`, `Number.prototype` and `Boolean.prototype` keep their fast properties while an
 * instance is up and after it shuts down (issue #1161): the brand-patch registry's toFastProperties construct takes an
 * already-fast primitive-wrapper prototype to dictionary mode on Node 24 and Node 26, and no plain-JS construct takes
 * one back out, so the registry must never run the construct on those three hosts. The wrapper writes alone leave a
 * fast prototype fast, so the plain-JS answer is fast at both checkpoints. Fails until #1161 is fixed.
 *
 * @description
 * A child process of its own runs with `--allow-natives-syntax`, because `%HasFastProperties` is the only honest read
 * of the mode: everything observable from plain JavaScript (own names, descriptors, attribute order) is identical in
 * both. It reports the mode of the standard built-in prototypes the registry covers while an instance is up with the
 * brand wrappers installed and after the instance shuts down.
 *
 * @module tests/vitests/suites/builtins/prototype-primitive-wrapper-fast-properties
 */

import { describe, it, expect, beforeAll } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const BASE = path.resolve(ROOT, "api_tests/api_test_run_host_builtin_writes/api");

/** The standard built-in prototypes the brand-patch registry covers. */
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

/** The fast-mode answer every prototype is held to at the checkpoints it is checked at. */
const ALL_FAST = Object.fromEntries(NAMES.map((name) => [name, true]));

/**
 * The child: report the mode at the two running checkpoints, then print one RESULT line.
 * @type {string}
 */
const CHILD = `
	const names = ${JSON.stringify(NAMES)};
	const snapshot = () => {
		const out = {};
		for (const name of names) out[name] = %HasFastProperties(globalThis[name].prototype);
		return out;
	};
	const { default: slothlet } = await import("@cldmv/slothlet");
	const nativeGetTime = Date.prototype.getTime;
	const api = await slothlet({ base: ${JSON.stringify(BASE)}, mode: "eager", runtime: "async", silent: true });
	await api.data.state();
	const result = { whileUp: snapshot(), wrappedWhileUp: Date.prototype.getTime !== nativeGetTime };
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

describe("the primitive-wrapper prototypes keep their fast properties through an instance's life", () => {
	it("while an instance is up and the brand wrappers are installed", () => {
		expect(result.wrappedWhileUp).toBe(true);
		expect(result.whileUp).toEqual(ALL_FAST);
	});

	it("after the instance shuts down", () => {
		expect(result.afterShutdown).toEqual(ALL_FAST);
	});
});
