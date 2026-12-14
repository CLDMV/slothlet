/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/call-after-await-caller.test.vitest.mjs
 *	@Date: 2026-12-13T00:00:00-08:00 (1797148800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T00:00:00-08:00 (1797148800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's code after an await is still that module.
 *
 * @description
 * A module's member that calls another module's leaf names the module as the caller before an await, and still
 * does after a timer, `await null`, a promise chain or several awaits in a row. A rule on that module's route
 * to the leaf judges it as that module either way. Rows cover a module's own Proxy export, a plain class
 * instance, named function exports and code a module handed out.
 *
 * Fixture: `api_tests/api_test_await_caller` (`user`, `px`, `pi`, `pf`, `ph`, `hop`).
 *
 * @module tests/vitests/suites/permissions/call-after-await-caller
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../../../api_tests/api_test_await_caller");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** Members that call the leaf before and after awaiting, and what the leaf names as its caller for a module at `at`. */
const instanceRows = (at) => {
	const who = at.join(".");
	return [
		["before", who],
		["timer", who],
		["nul", who],
		["chain", who],
		["nested", `${who}|${who}`],
		["beforeThenAfter", `${who}|${who}`]
	];
};

/** The shapes of module a member can be found on: its api path, and what each member's call names. */
const SHAPES = [
	// A class instance a module exports through its own Proxy (folder-named file).
	{ label: "own Proxy export", at: ["px"], names: instanceRows(["px"]) },
	// A plain class instance in a file with no sibling named for the folder.
	{
		label: "plain class instance",
		at: ["pi", "other"],
		names: instanceRows(["pi", "other"]).map(([m, w]) => [m, w.replaceAll("pi.other", `pi.other.${m}`)])
	},
	// Named function exports: each leaf is its own caller.
	{
		label: "function exports",
		at: ["pf"],
		names: [
			["before", "pf.before"],
			["timer", "pf.timer"],
			["nul", "pf.nul"]
		]
	}
];

const ALLOW_ALL = { mode: "on", policy: "allow", rules: [] };

describe.each(CONFIGS)("a module's call after an await ($mode / $runtime)", (config) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	const boot = (permissions) => slothlet({ base: ROOT, ...config, silent: true, permissions });

	for (const shape of SHAPES) {
		describe(shape.label, () => {
			it.each(shape.names)("%s names the module as the caller", async (member, want) => {
				api = await boot(ALLOW_ALL);
				expect(await api.user.callPath(shape.at, member)).toBe(want);
			});

			it.each(shape.names)("%s names the module as the caller once another member has been called", async (member, want) => {
				api = await boot(ALLOW_ALL);
				await api.user.callPath(shape.at, "before");
				expect(await api.user.callPath(shape.at, member)).toBe(want);
			});

			it.each(shape.names)("%s goes through when no rule refuses the module", async (member, want) => {
				api = await boot({ mode: "on", policy: "allow", rules: [{ caller: "nobody.**", target: "hop.**", effect: "deny" }] });
				expect(await api.user.callPath(shape.at, member)).toBe(want);
			});

			it.each(shape.names)("%s is refused when a rule refuses the module", async (member) => {
				const who = shape.at.join(".");
				api = await boot({
					mode: "on",
					policy: "allow",
					rules: [
						{ caller: who, target: "hop.**", effect: "deny" },
						{ caller: `${who}.**`, target: "hop.**", effect: "deny" }
					]
				});
				const got = await api.user.callPath(shape.at, member);
				expect(String(got).startsWith("SlothletError")).toBe(true);
			});
		});
	}

	// Where the module's code is not run under its caller's ceiling, a rule that allows the module and refuses the
	// caller lets its route through, before and after an await alike.
	for (const shape of SHAPES.filter(({ at }) => at[0] !== "px")) {
		it.each(shape.names)(
			`${shape.label}: %s goes through when a rule allows the module and refuses the outer caller`,
			async (member, want) => {
				const who = shape.at.join(".");
				api = await boot({
					mode: "on",
					policy: "allow",
					rules: [
						{ caller: "user.**", target: "hop.**", effect: "deny" },
						{ caller: who, target: "hop.**", effect: "allow" },
						{ caller: `${who}.**`, target: "hop.**", effect: "allow" }
					]
				});
				expect(await api.user.callPath(shape.at, member)).toBe(want);
			}
		);
	}

	describe("code a module handed out", () => {
		const rows = [
			["make", "before", false, "ph.make"],
			["make", "timer", false, "ph.make"],
			["make", "nul", false, "ph.make"],
			["makeFn", null, false, "ph.makeFn"],
			["makeInstance", "before", false, "ph.makeInstance"],
			["makeInstance", "nul", false, "ph.makeInstance"],
			["makeInstance", "viaGetter", true, "ph.makeInstance"]
		];
		it.each(rows)("%s.%s names the module that handed it out", async (maker, member, read, want) => {
			api = await boot(ALLOW_ALL);
			expect(await api.user.callMade(maker, member, read)).toBe(want);
		});
	});
});
