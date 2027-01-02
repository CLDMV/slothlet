/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/crossing-clone.test.vitest.mjs
 *	@Date: 2026-11-11T10:55:34-08:00 (1794423334)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:33-08:00 (1798825533)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview The platform's cloning functions take another module's data as plain JavaScript does.
 *
 * @description
 * With the permission system on, data one module hands another is a view. `structuredClone`, `v8.serialize` and
 * `postMessage` copy it as they copy the data itself: the answers are those of the same code run on the owner imported
 * as a plain module. The copy is the caller's own and holds nothing of the owner's. The wrappers that make this work
 * are installed once, whatever the number of instances, and are gone when the last instance shuts down.
 * @module tests/vitests/suites/permissions/crossing-clone
 */

import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { apiPart } from "../../setup/vitest-helper.mjs";
import { makeApiPartMounter } from "../../setup/api-instance.mjs";

const FIXTURE = resolve("api_tests/api_test_crossing_rules");
const nativeClone = globalThis.structuredClone;

const matrix = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			{ name: "permissions off", permissions: null },
			{ name: "precise", permissions: { policy: "allow", caller: { attribution: "precise" } } },
			{ name: "fast", permissions: { policy: "allow", caller: { attribution: "fast" } } }
		].map((entry) => ({ mode, runtime, ...entry }))
	)
);

const mount = makeApiPartMounter(FIXTURE, apiPart);

/** The answers on the owner's module imported as a plain module: what plain JavaScript gives. */
let plain;

beforeAll(async () => {
	const owner = await import(`${pathToFileURL(join(apiPart(FIXTURE, "owner"), "owner.mjs")).href}?plain-twin`);
	const reader = await import(`${pathToFileURL(join(apiPart(FIXTURE, "reader"), "reader.mjs")).href}?plain-twin`);
	plain = await reader.clones(owner);
});

describe.each(matrix)("cloning another module's data > $mode / $runtime / $name", ({ mode, runtime, permissions }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("copies it as plain JavaScript copies the data itself", async () => {
		api = await mount({ mode, runtime, ...(permissions ? { permissions } : {}) });
		// The twin's own answers are checked first, so a twin that failed to copy cannot pass for the expected value.
		expect(plain).toMatchObject({
			member: '{"b":1}',
			serialize: '{"b":1}',
			posted: '{"theirs":[1,2,3]}',
			withFunction: "threw DataCloneError",
			copyIsPlain: "true"
		});
		expect(await api.reader.clones()).toEqual(plain);
	});
});

describe("cloning another module's data > the wrappers", () => {
	it("are installed once for any number of instances and removed with the last one", async () => {
		expect(globalThis.structuredClone).toBe(nativeClone);
		const first = await mount({ permissions: { policy: "allow" } });
		const installed = globalThis.structuredClone;
		expect(installed).not.toBe(nativeClone);
		const second = await mount({ permissions: { policy: "allow" } });
		expect(globalThis.structuredClone).toBe(installed);
		await first.shutdown();
		expect(globalThis.structuredClone).toBe(installed);
		await second.shutdown();
		expect(globalThis.structuredClone).toBe(nativeClone);
		expect(structuredClone({ a: 1 })).toEqual({ a: 1 });
	});
});
