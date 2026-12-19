/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-routes.test.vitest.mjs
 *	@Date: 2026-12-19T10:53:19-08:00 (1797706399)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T11:27:08-08:00 (1797708428)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Every route that creates, replaces or deletes a member of the api root answers as the same change on a
 * plain object (#1717): the value read, the listing, `in`, the descriptor's attributes, `false` from a closed root and a
 * read-only member, and a `TypeError` for the same refusal in strict code. A plain object given the same changes is the
 * expected answer. Eager and lazy, async and live, permissions off and on.
 *
 * Fixture: `api_tests/api_test_root_placement`.
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

const ROUTES = {
	assign: (target, key, value) => {
		"use strict";
		target[key] = value;
		return true;
	},
	define: (target, key, value) => {
		Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });
		return true;
	},
	reflectSet: (target, key, value) => Reflect.set(target, key, value),
	reflectDefine: (target, key, value) =>
		Reflect.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true }),
	assignMany: (target, key, value) => {
		Object.assign(target, { [key]: value });
		return true;
	},
	defineMany: (target, key, value) => {
		Object.defineProperties(target, { [key]: { value, writable: true, enumerable: true, configurable: true } });
		return true;
	}
};

/**
 * What a target shows of one member.
 * @param {object} target - The api or the twin.
 * @param {string} key - The member.
 * @returns {object} Its answers.
 */
function shown(target, key) {
	const descriptor = Object.getOwnPropertyDescriptor(target, key);
	const value = target[key];
	return {
		value: value !== null && typeof value === "object" ? JSON.parse(JSON.stringify(value)) : typeof value === "function" ? value() : value,
		listed: Object.keys(target).includes(key),
		has: key in target,
		attributes: descriptor ? { writable: descriptor.writable, enumerable: descriptor.enumerable } : undefined
	};
}

/**
 * Run a change, answering what it returned or the name of what it threw.
 * @param {function(): *} change - The change.
 * @returns {*} Its answer.
 */
function outcome(change) {
	try {
		return change();
	} catch (error) {
		return error?.name ?? "threw";
	}
}

describe.each(MATRIX)(
	"root member routes answer as a plain object — $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		async function load() {
			const config = { base: path.join(FIXTURE, "base"), mode, runtime, silent: true };
			if (permissions === "on") config.permissions = { mode: "on", policy: "allow" };
			api = await slothlet(config);
			return api;
		}

		it.each(Object.keys(ROUTES))("%s creates, replaces and lists a member as on a plain object", async (route) => {
			await load();
			const twin = {};
			for (const value of [{ v: 1 }, () => "fn", 3]) {
				expect(outcome(() => ROUTES[route](api, "member", value))).toBe(outcome(() => ROUTES[route](twin, "member", value)));
				expect(shown(api, "member")).toEqual(shown(twin, "member"));
			}
		});

		it.each(["delete", "reflectDelete"])(
			"%s removes the member as on a plain object, and a member made again reads anew",
			async (route) => {
				await load();
				const twin = {};
				const remove = route === "delete" ? (target, key) => delete target[key] : (target, key) => Reflect.deleteProperty(target, key);
				for (const target of [api, twin]) target.gone = { v: 1 };
				expect(remove(api, "gone")).toBe(remove(twin, "gone"));
				expect(shown(api, "gone")).toEqual(shown(twin, "gone"));
				for (const target of [api, twin]) target.gone = { v: 9 };
				expect(shown(api, "gone")).toEqual(shown(twin, "gone"));
			}
		);

		it("a read-only member and a closed root refuse a change as a plain object does, false or a TypeError in strict code", async () => {
			await load();
			const twin = {};
			for (const target of [api, twin])
				Object.defineProperty(target, "fixed", { value: 1, writable: false, enumerable: true, configurable: true });
			for (const route of ["assign", "reflectSet", "assignMany"])
				expect([route, outcome(() => ROUTES[route](api, "fixed", 2))]).toEqual([route, outcome(() => ROUTES[route](twin, "fixed", 2))]);
			expect(shown(api, "fixed")).toEqual(shown(twin, "fixed"));
			for (const target of [api, twin]) Object.preventExtensions(target);
			for (const route of Object.keys(ROUTES))
				expect([route, outcome(() => ROUTES[route](api, "late", 1))]).toEqual([route, outcome(() => ROUTES[route](twin, "late", 1))]);
			expect(shown(api, "late")).toEqual(shown(twin, "late"));
		});

		it("a module's self routes create members the host reads as written", async () => {
			await load();
			for (const route of ["assign", "define", "reflectSet", "reflectDefine", "assignMany", "defineMany"]) {
				expect([route, api.act.change(route, `by_${route}`, { v: route })]).toEqual([route, "done"]);
				expect(api[`by_${route}`].v).toBe(route);
				expect(Object.keys(api)).toContain(`by_${route}`);
			}
		});
	}
);
