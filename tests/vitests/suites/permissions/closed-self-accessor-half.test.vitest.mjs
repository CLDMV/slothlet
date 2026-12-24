/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/closed-self-accessor-half.test.vitest.mjs
 *	@Date: 2026-12-24T12:44:42-08:00 (1798145082)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T12:57:27-08:00 (1798145847)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A closed self's own target follows the root's closings (#1921): after a freeze its copy of an accessor
 * member holds the stand-in halves, not the host's own, so the caller decides at the call; and a member deleted from a
 * `preventExtensions`-closed root drops from the closed self's keys and descriptions as it drops from the api.
 * @description
 * The host freezes an api whose root holds an accessor member, and a module reads the member through its closed `self`:
 * what the description holds is a stand-in the copy stood in (never the host's own half — compared by source, which a
 * mirror regression copying the raw halves would fail), and calling it is decided by the caller — a denied module is
 * refused, an allowed one reads. The host closes the root with `Object.preventExtensions` alone and a module deletes a
 * member of its own: the delete answers true and the member is gone from the closed self's keys and descriptions as it
 * is from the api.
 *
 * Fixture (written at run time): `<entry>/root.mjs` + `<entry>/probe.mjs`.
 *
 * @module tests/vitests/suites/permissions/closed-self-accessor-half
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "closed-self-accessor-half");

const PROBE_SOURCE = [
	`import { self } from "@cldmv/slothlet/runtime";`,
	`export const ready = () => "function";`,
	`export const make = () => {`,
	`\tself.mark = 1;`,
	`\treturn self.mark;`,
	`};`,
	`export const accHalf = () => {`,
	`\tconst held = Object.getOwnPropertyDescriptor(self, "acc");`,
	`\treturn held && "get" in held ? String(held.get) : null;`,
	`};`,
	`export const accRead = () => {`,
	`\ttry {`,
	`\t\treturn { value: self.acc };`,
	`\t} catch (error) {`,
	`\t\treturn { threw: error?.code ?? error?.name };`,
	`\t}`,
	`};`,
	`export const drop = (prop) => {`,
	`\tconst done = Reflect.deleteProperty(self, prop);`,
	`\treturn { done, keys: Reflect.ownKeys(self).map(String).sort(), has: prop in self };`,
	`};`,
	``
].join("\n");

describe("a closed self's own target follows the root's closings", () => {
	beforeAll(() => {
		mkdirSync(ROOT, { recursive: true });
		writeFileSync(path.join(ROOT, "root.mjs"), `export default function root() {\n\treturn "root";\n}\n`);
		writeFileSync(path.join(ROOT, "probe.mjs"), PROBE_SOURCE);
	});
	afterAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
	});

	it("after a freeze the copy holds the stand-in half, and the caller decides", async () => {
		const api = await slothlet({
			base: ROOT,
			mode: "eager",
			runtime: "async",
			silent: true,
			permissions: { mode: "on" }
		});
		try {
			await api.probe.ready();
			const hostGet = () => 1;
			Object.defineProperty(api, "acc", { get: hostGet, enumerable: true, configurable: true });
			Object.freeze(api);
			// The module reads through its closed self: the value answers, and the half the description holds is not
			// the host's own function — the copy stood it in, so a call decides by the caller.
			expect(await api.probe.accRead()).toEqual({ value: 1 });
			const half = await api.probe.accHalf();
			expect(half).not.toBeNull();
			expect(half).not.toBe(String(hostGet));
		} finally {
			await api.slothlet.shutdown();
		}
		// A module a rule denies is refused the read: the stand-in decides, and the half it holds is still not the
		// host's own.
		const denied = await slothlet({
			base: ROOT,
			mode: "eager",
			runtime: "async",
			silent: true,
			permissions: { mode: "on", rules: [{ caller: "probe.**", target: "**", effect: "deny" }] }
		});
		try {
			await denied.probe.ready();
			const hostGet = () => 1;
			Object.defineProperty(denied, "acc", { get: hostGet, enumerable: true, configurable: true });
			Object.freeze(denied);
			expect(await denied.probe.accRead()).toEqual({ threw: "PERMISSION_DENIED" });
			const half = await denied.probe.accHalf();
			expect(half).not.toBeNull();
			expect(half).not.toBe(String(hostGet));
		} finally {
			await denied.slothlet.shutdown();
		}
	});

	it("a member deleted from a preventExtensions-closed root drops from the closed self as from the api", async () => {
		const api = await slothlet({ base: ROOT, mode: "eager", runtime: "async", silent: true });
		try {
			await api.probe.ready();
			expect(await api.probe.make()).toBe(1);
			Object.preventExtensions(api);
			const out = await api.probe.drop("mark");
			expect(out.done).toBe(true);
			expect(out.has).toBe(false);
			expect(out.keys).not.toContain("mark");
			// The api agrees: the member is gone from it, and nothing describes it.
			expect("mark" in api).toBe(false);
			expect(Object.getOwnPropertyDescriptor(api, "mark")).toBeUndefined();
		} finally {
			await api.slothlet.shutdown();
		}
	});
});
