/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/module-inspect-direct.test.vitest.mjs
 *	@Date: 2026-12-18T10:00:00-08:00 (1797616800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T10:00:00-08:00 (1797616800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that calls a value's inspect hook by hand is handed the node, never the value under it, and a
 * value whose hook answers itself prints as plain JS prints it (#1400 #1401).
 * @module tests/vitests/suites/unified-wrapper/module-inspect-direct
 */

import util from "node:util";
import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_module_inspect_direct");
const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const OPEN = { mode: "on", policy: "allow" };

const twins = {};
beforeAll(async () => {
	globalThis.__inspectDirect = undefined;
	Object.assign(twins, await import(resolve(FIXTURE, "v", "x.mjs")));
});

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

describe.each(matrix)("a module's own call of a value's inspect hook ($mode, $runtime)", ({ mode, runtime }) => {
	const load = async () => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: OPEN });
	};

	it.each([
		["guard", 2],
		["subUrl", 2],
		["url", -1],
		["headers", -1],
		["emptyUrl", -1],
		["protoUrl", -1]
	])("%s at depth %i hands back a node, not the raw value", async (name, depth) => {
		await load();
		const result = await api.guest.call.direct(`x.${name}`, depth);
		expect(result.raw).toBe(null);
	});

	it("a class instance whose hook answers itself is shown by its members, not as a Proxy", async () => {
		await load();
		const text = await api.guest.call.shown("x.guard");
		expect(text).not.toMatch(/^Proxy\(/);
		expect(text).toContain("a: 1");
	});

	it.each(["subUrl", "url", "headers", "emptyUrl"])("%s prints what plain JS prints", async (name) => {
		await load();
		expect(await api.guest.call.shown(`x.${name}`)).toBe(util.inspect(twins[name]));
	});

	it("a class instance whose hook answers itself is named by its class, as plain JS prints it", async () => {
		await load();
		expect(await api.guest.call.shown("x.guard")).toBe(util.inspect(twins.guard));
	});

	it("a plain object's hook runs once, on the node, and prints what plain JS prints", async () => {
		await load();
		globalThis.__inspectDirect.runs = 0;
		const text = await api.guest.call.shown("x.plain");
		expect(globalThis.__inspectDirect.runs).toBe(1);
		expect(globalThis.__inspectDirect.thisIsProxy).toBe(true);
		expect(text).toBe(util.inspect(twins.plain));
	});
});

const denyMember = (target) => ({ mode: "on", policy: "allow", rules: [{ caller: "guest.**", target, effect: "deny" }] });
const MEMBER_DENY = { url: "v.x.url.href", subUrl: "v.x.subUrl.href", emptyUrl: "v.x.emptyUrl.href", headers: "v.x.headers.get" };

describe.each(matrix)("a member the reader is refused is never printed ($mode, $runtime)", ({ mode, runtime }) => {
	const loadDenied = async (name) => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: denyMember(MEMBER_DENY[name]) });
	};

	it.each(Object.keys(MEMBER_DENY))("%s: the print, and a direct hook call at depth 2 and -1", async (name) => {
		await loadDenied(name);
		const prints = [
			await api.guest.call.shown(`x.${name}`),
			await api.guest.call.directText(`x.${name}`, 2),
			await api.guest.call.directText(`x.${name}`, -1)
		];
		const plainDirect = (depth) => {
			const answer = twins[name][util.inspect.custom](depth, {}, util.inspect);
			return typeof answer === "string" ? answer : util.inspect(answer);
		};
		if (name === "headers") {
			// Nothing of a headers' print is refused by a deny on a method: it prints as plain JS does.
			expect(prints[0]).toBe(util.inspect(twins.headers));
			expect(prints[1]).toBe(plainDirect(2));
			expect(prints[2]).toBe(plainDirect(-1));
			return;
		}
		for (const text of prints) {
			expect(text).not.toContain("href");
			expect(text).not.toContain(`${twins[name].origin}${twins[name].pathname}`);
			expect(text).toContain("origin");
		}
	});
});

describe.each(matrix)("a node printed in a full-isolation run shows what plain JS prints ($mode, $runtime)", ({ mode, runtime }) => {
	it.each(["guard", "subUrl", "url", "headers", "emptyUrl", "protoUrl", "plain"])("%s", async (name) => {
		api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, permissions: OPEN });
		let plain;
		try {
			plain = util.inspect(twins[name]);
		} catch {
			plain = "throws";
		}
		expect(await api.guest.call.shownInRun(`x.${name}`)).toBe(plain);
	});
});
