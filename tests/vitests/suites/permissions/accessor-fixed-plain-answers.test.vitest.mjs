/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/accessor-fixed-plain-answers.test.vitest.mjs
 *	@Date: 2026-12-21T13:53:03-08:00 (1797889983)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T13:55:19-08:00 (1798840519)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A definition that supplies a function and that plain JavaScript refuses anyway (a member already fixed
 * and described differently) gets the language's answer on every kind of node: `Reflect.defineProperty`
 * returns `false` and `Object.defineProperty` throws the engine's `TypeError`. A definition plain JavaScript would accept
 * (a new member, a configurable one) gets the named refusal beside it (#1379).
 * @module tests/vitests/suites/permissions/accessor-fixed-plain-answers
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";
import { make, specOf, twinOf } from "../../../../api_tests/api_test_accessor_refuse/lib/steps.mjs";

const FIXTURE = resolve("api_tests/api_test_accessor_refuse");
const KINDS = ["obj", "fn", "cls", "inst", "arr"];
const NAMED = { threw: "PERMISSION_MEMBER_FIXED_ACCESSOR", typeError: true };
const ROUTES = ["defineProperty", "reflect"];

const matrix = ["on", "off", "disabled"].flatMap((permissionMode) => ["eager", "lazy"].map((mode) => ({ permissionMode, mode })));

describe.each(matrix)("a definition plain JavaScript refuses answers as it does > $permissionMode / $mode", ({ permissionMode, mode }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	const build = async () => {
		api = await slothlet({
			base: join(FIXTURE, "base"),
			mode,
			silent: true,
			api: { mutations: { freeze: true } },
			permissions: { mode: permissionMode, policy: "allow" }
		});
		await api.slothlet.api.add("m", join(FIXTURE, "m"), { id: "m" });
		for (const kind of KINDS) await api.m[kind];
		return api;
	};

	it.each(KINDS)("a function on the %s node's member that was fixed in two steps answers as the plain twin does", async (kind) => {
		await build();
		const node = api.m[kind];
		const twin = twinOf(kind);
		for (const target of [node, twin]) {
			expect(make(target, "ax", specOf("get"), "defineProperty")).toBe(true);
			expect(make(target, "ax", specOf("fix"), "defineProperty")).toBe(true);
		}
		for (const how of ROUTES) {
			const plain = make(twin, "ax", specOf("get2"), how);
			expect(plain === false || plain?.typeError === true).toBe(true);
			expect(make(node, "ax", specOf("get2"), how)).toEqual(plain);
		}
		// Beside it, a definition plain JavaScript accepts is refused by name.
		for (const how of ROUTES) {
			expect(make(twin, "nw", specOf("get+fix"), how)).not.toEqual(NAMED);
			expect(make(node, "nw", specOf("get+fix"), "defineProperty")).toEqual(NAMED);
			expect(make(node, "nw", specOf("get+fix"), "reflect")).toEqual(NAMED);
		}
	});
});
