/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/async-scope-entry-unwritable.test.vitest.mjs
 *	@Date: 2026-12-19T15:41:46-08:00 (1797723706)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:55:45-08:00 (1797724545)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The async runtime starts and runs when `AsyncResource.prototype.runInAsyncScope` cannot be replaced
 * (#1524).
 *
 * @description
 * The first instance on the async runtime puts a wrapper over `AsyncResource.prototype.runInAsyncScope()`, to carry
 * the run around an entry into the resource's scope. Where the prototype does not take it — an accessor whose setter
 * keeps its own method, or a frozen prototype, where the write throws — the instance still starts, the method in place
 * is left as it is, and a resource's scope runs as Node runs it. The frozen prototype cannot be thawed, so its group
 * runs last in this file, which runs in a process of its own.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { AsyncResource } from "node:async_hooks";
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "async-scope-entry-unwritable");

/**
 * Node's own `runInAsyncScope()`, read before any instance starts.
 * @type {Function}
 */
const NODE_RUN_IN_ASYNC_SCOPE = AsyncResource.prototype.runInAsyncScope;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(ROOT, "api", "guest"), { recursive: true });
	writeFileSync(
		path.join(ROOT, "api", "guest", "guest.mjs"),
		[
			'import { self, context } from "@cldmv/slothlet/runtime";',
			"/**",
			" * Enter a resource inside the module's own run and answer what its scope ran.",
			" * @param {*} res - The resource.",
			" * @returns {Promise<*>} The scope's answer and the context user it read.",
			" */",
			"export function enter(res) {",
			'\treturn self.slothlet.context.run({ user: "visitor" }, () => res.runInAsyncScope((value) => `${value}|${context.user ?? null}`, null, "ran"));',
			"}"
		].join("\n") + "\n"
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	[
		["permissions off", undefined],
		["permissions on", { mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "job.**", effect: "deny" }] }]
	].map(([name, permissions]) => ({ mode, name, permissions }))
);

/**
 * Start an instance on the async runtime.
 * @param {string} mode - The load mode.
 * @param {object|undefined} permissions - The permission settings.
 * @returns {Promise<object>} The api.
 */
async function start(mode, permissions) {
	const api = await slothlet({
		base: path.join(ROOT, "api"),
		runtime: "async",
		mode,
		silent: true,
		...(permissions ? { permissions } : {})
	});
	await api.guest;
	return api;
}

describe.each(MATRIX)("runInAsyncScope behind an accessor whose setter keeps its own method > $mode / $name", ({ mode, permissions }) => {
	const prototype = AsyncResource.prototype;
	let descriptor;
	let accessor;

	beforeAll(() => {
		descriptor = Object.getOwnPropertyDescriptor(prototype, "runInAsyncScope");
		accessor = {
			configurable: true,
			enumerable: false,
			get: () => NODE_RUN_IN_ASYNC_SCOPE,
			set: () => {}
		};
		Object.defineProperty(prototype, "runInAsyncScope", accessor);
	});

	afterAll(() => {
		Object.defineProperty(prototype, "runInAsyncScope", descriptor);
	});

	it("the instance starts, the accessor stays in place, and a resource's scope runs", async () => {
		const api = await start(mode, permissions);
		try {
			const installed = Object.getOwnPropertyDescriptor(prototype, "runInAsyncScope");
			expect(installed.get).toBe(accessor.get);
			expect(installed.set).toBe(accessor.set);
			expect(await api.guest.enter(new AsyncResource("job"))).toMatch(/^ran\|/);
		} finally {
			await api.shutdown();
		}
		expect(Object.getOwnPropertyDescriptor(prototype, "runInAsyncScope").get).toBe(accessor.get);
	});
});

describe.each(MATRIX)("runInAsyncScope on a frozen prototype > $mode / $name", ({ mode, permissions }) => {
	beforeAll(() => {
		Object.freeze(AsyncResource.prototype);
	});

	it("the instance starts, Node's own method stays in place, and a resource's scope runs", async () => {
		const api = await start(mode, permissions);
		try {
			expect(AsyncResource.prototype.runInAsyncScope).toBe(NODE_RUN_IN_ASYNC_SCOPE);
			expect(await api.guest.enter(new AsyncResource("job"))).toMatch(/^ran\|/);
		} finally {
			await api.shutdown();
		}
		expect(AsyncResource.prototype.runInAsyncScope).toBe(NODE_RUN_IN_ASYNC_SCOPE);
	});
});
