/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-unloaded-node-await-first.test.vitest.mjs
 *	@Date: 2026-12-12T00:00:00-08:00 (1797062400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T02:13:31-08:00 (1797070411)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf that awaits the node before reading its member answers eager's values on the first call too
 * (#1334).
 *
 * @description
 * Fixture, written by the suite:
 *
 * ```js
 * // api/data/obj2.mjs
 * export const marker = 1;
 * // api/data/other.mjs
 * export function other() { return "other"; }
 * // api/writer.mjs
 * export async function f() {
 * 	return (await self.data.obj2).rg ?? null;
 * }
 * ```
 *
 * `data` is a folder nothing has loaded, `obj2` a file of its own without `rg`. Reading a member of the unloaded
 * folder starts the load and hands back a stand-in, which is a value: `??`, `||` and `if` see it until the node has
 * loaded. Awaiting the node first (`await self.data.obj2`, or the host form `await api.data.obj2`) waits for the
 * load, so the awaited form answers `null` on the first call, as eager does. The rows pin the awaited form in eager
 * and lazy — leaf form and host form — and count what loads the folder: reading the folder itself or asking its
 * `typeof` does not, reading a member starts the load, awaiting it or calling into it waits for it. No row pins
 * `undefined` as an answer.
 * @module tests/vitests/suites/lazy/lazy-unloaded-node-await-first
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const BASE = path.join(ROOT, "tmp", "lazy-unloaded-node-await-first-base");

const HEADER = [
	"/**",
	" *",
	" *\t@Project: @cldmv/slothlet",
	" *\t@Filename: tmp/lazy-unloaded-node-await-first-base/writer.mjs",
	" *\t@Date: 2026-12-12T00:00:00-08:00 (1796976000)",
	" *\t@Author: Nate Corcoran <CLDMV>",
	" *\t@Email: <Shinrai@users.noreply.github.com>",
	" *\t-----",
	" *\t@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)",
	" *\t@Last modified time: 2026-12-12T00:00:00-08:00 (1796976000)",
	" *\t-----",
	" *\t@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.",
	" *",
	" */",
	""
].join("\n");

beforeAll(() => {
	rmSync(BASE, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	writeFileSync(path.join(BASE, "data", "obj2.mjs"), [HEADER, "export const marker = 1;", ""].join("\n"));
	writeFileSync(path.join(BASE, "data", "other.mjs"), [HEADER, "export function other() {", '\treturn "other";', "}", ""].join("\n"));
	writeFileSync(
		path.join(BASE, "writer.mjs"),
		[
			HEADER,
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"export async function f() {",
			"\treturn (await self.data.obj2).rg ?? null;",
			"}",
			""
		].join("\n")
	);
});

afterAll(() => {
	rmSync(BASE, { recursive: true, force: true });
});

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

const LAZY_CONFIGS = [
	{ mode: "lazy", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)("a read of an unloaded folder's member (#1334) > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	it("a leaf that awaits the node first answers [null, null] on the first call too", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		expect([await api.writer.f(), await api.writer.f()]).toEqual([null, null]);
	});

	it("the host form of the awaited read answers [null, null] too", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		const read = async () => (await api.data.obj2).rg ?? null;
		expect([await read(), await read()]).toEqual([null, null]);
	});

	it("calling into the folder waits for the load and answers the member's value", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		expect(await api.data.other()).toBe("other");
	});
});

describe.each(LAZY_CONFIGS)("what a read of an unloaded folder loads (#1334) > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	it("reading the folder itself or asking its typeof does not load it; a member read starts the load; awaiting it waits", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		// Before the load `type` is a Symbol (`Symbol(unmaterialized)`, `Symbol(inFlight)`);
		// once loaded it is the plain string "namespace".
		const state = () => {
			const type = api.slothlet.node(api.data)?.type;
			return typeof type === "string" ? type : type?.description;
		};
		expect(state()).toBe("unmaterialized");
		void api.data;
		expect(state()).toBe("unmaterialized");
		void typeof api.data;
		expect(state()).toBe("unmaterialized");
		void api.data.obj2;
		expect(state()).toBe("inFlight");
		await api.data.obj2;
		expect(state()).toBe("namespace");
	});
});
