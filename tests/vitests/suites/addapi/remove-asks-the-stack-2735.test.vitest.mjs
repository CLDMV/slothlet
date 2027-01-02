/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/remove-asks-the-stack-2735.test.vitest.mjs
 *	@Date: 2027-01-02T00:00:00-08:00 (1798876800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T00:00:00-08:00 (1798876800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Regression coverage (#2735): removing an add asks the ownership stack instead of the add's own
 * reload record, so whatever a removal leaves behind is decided by the same function that decides every other
 * placement.
 *
 * The rows below answer, for each removal, what `rec.m.fn` runs afterwards. When an add covers a delete, the
 * removal must answer the value the stack still holds UNDER it: the next add in line, the host's own write, or
 * "gone" when nothing stands under the removed add. When an add covers a whole deleted folder, the folder stays
 * deleted after the add is removed. Deletes made by a module through `self` are asked of the stack the same way
 * as deletes made by the host. Before the fix, a removal consulted only the add's own reload record, so it
 * answered the file's value (or nothing) instead of what the stack held under the removed add.
 * @module tests/vitests/suites/addapi/remove-asks-the-stack-2735
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURES = path.join(path.dirname(TEST_DIRS.API_TEST), "api_test_2735_removal_asks_the_stack");
const BASE = path.join(FIXTURES, "b"); // rec/m.mjs: fn(), other(); rec/n.mjs: n
const ADDED = path.join(FIXTURES, "a"); // store.mjs: old(), one(), take() (deletes self.p.store.old)

const MERGE_REPLACE = { mode: "merge-replace" };
const REPLACE = { mode: "replace" };
const MERGE = { mode: "merge" };

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		["on", "off"].map((perm) => ({
			name: `${mode.toUpperCase()}${runtime === "live" ? "_LIVE" : ""}_PERM_${perm.toUpperCase()}`,
			config: { mode, runtime, permissions: { mode: perm }, api: { collision: { override: true } }, diagnostics: true }
		}))
	)
);

const REMOVE_VARIANTS = [
	["by id", "id"],
	["by path", "path"]
];

/**
 * Calls a leaf, reporting a thrown error as `ERR <message>` instead of failing, so one answer shows the whole
 * aftermath of the removals.
 * @param {Function} call - Zero-arg call to run.
 * @returns {Promise<string>} The call's answer, or the error marker.
 */
async function attempt(call) {
	try {
		return await call();
	} catch (error) {
		return `ERR ${error.message}`;
	}
}

/**
 * Normalizes an answer of `rec.m.fn` the way the rows read it: a member that no longer runs anything reports
 * "gone" whatever the underlying error says.
 * @param {string} value - Raw answer.
 * @returns {string} Normalized answer.
 */
function gone(value) {
	return String(value).replace(/.*is not a function.*/, "gone");
}

/**
 * Reads `rec.m.fn` through the normalized answer helper.
 * @param {object} api - Composed api.
 * @returns {Promise<string>} Normalized answer of `fn`.
 */
async function fn(api) {
	return gone(await attempt(() => api.rec.m.fn()));
}

/**
 * Reads `p.store.old` through the normalized answer helper.
 * @param {object} api - Composed api.
 * @returns {Promise<string>} Normalized answer of `old`.
 */
async function old(api) {
	return gone(await attempt(() => api.p.store.old()));
}

/**
 * A leaf object the rows add over `fn`: its own `fn` answers the add's value.
 * @param {string} value - The add's answer.
 * @returns {object} Leaf with a `fn` member.
 */
function makeFn(value) {
	return { fn: () => value };
}

/**
 * Removes an add by id, or scoped to the api path it was added at.
 * @param {object} api - Composed api.
 * @param {string} how - "id" removes by id alone, "path" removes the id under its api path.
 * @param {string} id - The add's id.
 * @param {string} at - The api path the add was made at.
 * @returns {Promise<boolean>} Whether the removal removed something.
 */
async function removeBy(api, how, id, at) {
	return how === "id" ? api.slothlet.api.remove(id) : api.slothlet.api.remove(at, id);
}

describe.each(CONFIGS)("a removal asks the ownership stack, not the add's record (#2735) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it.each(REMOVE_VARIANTS)(
		"removing the newest add answers the next add in line, then that add with its own removal (D merge-replace, %s)",
		async (_label, how) => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			await api.rec.m.fn();
			await api.rec.n.n;
			delete api.rec.m.fn;
			await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: MERGE_REPLACE });
			await api.slothlet.api.add("rec.m", makeFn("D"), { id: "D", collision: MERGE_REPLACE });
			await removeBy(api, how, "C", "rec.m");
			expect(await fn(api)).toBe("D");
			await removeBy(api, how, "D", "rec.m");
			expect(await fn(api)).toBe("gone");
		}
	);

	it.each(REMOVE_VARIANTS)(
		"removing the newest add answers the next add in line, then that add with its own removal (D replace, %s)",
		async (_label, how) => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			await api.rec.m.fn();
			await api.rec.n.n;
			delete api.rec.m.fn;
			await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: MERGE_REPLACE });
			await api.slothlet.api.add("rec.m", makeFn("D"), { id: "D", collision: REPLACE });
			await removeBy(api, how, "C", "rec.m");
			expect(await fn(api)).toBe("D");
			await removeBy(api, how, "D", "rec.m");
			expect(await fn(api)).toBe("gone");
		}
	);

	it.each(REMOVE_VARIANTS)("removing an add over a host write answers the host write again (merge-replace, %s)", async (_label, how) => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.rec.m.fn();
		await api.rec.n.n;
		api.rec.m.fn = () => "host";
		await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: MERGE_REPLACE });
		await removeBy(api, how, "C", "rec.m");
		expect(await fn(api)).toBe("host");
	});

	it.each(REMOVE_VARIANTS)("removing an add over a host write answers the host write again (replace, %s)", async (_label, how) => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.rec.m.fn();
		await api.rec.n.n;
		api.rec.m.fn = () => "host";
		await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: REPLACE });
		await removeBy(api, how, "C", "rec.m");
		expect(await fn(api)).toBe("host");
	});

	it.each(REMOVE_VARIANTS)(
		"removing the newest add over a host write and an add answers the add, then the host write (D merge-replace, %s)",
		async (_label, how) => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			await api.rec.m.fn();
			await api.rec.n.n;
			api.rec.m.fn = () => "host";
			await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: MERGE_REPLACE });
			await api.slothlet.api.add("rec.m", makeFn("D"), { id: "D", collision: MERGE_REPLACE });
			await removeBy(api, how, "C", "rec.m");
			expect(await fn(api)).toBe("D");
			await removeBy(api, how, "D", "rec.m");
			expect(await fn(api)).toBe("host");
		}
	);

	it.each(REMOVE_VARIANTS)(
		"removing the newest add over a host write and an add answers the add, then the host write (D replace, %s)",
		async (_label, how) => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			await api.rec.m.fn();
			await api.rec.n.n;
			api.rec.m.fn = () => "host";
			await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: MERGE_REPLACE });
			await api.slothlet.api.add("rec.m", makeFn("D"), { id: "D", collision: REPLACE });
			await removeBy(api, how, "C", "rec.m");
			expect(await fn(api)).toBe("D");
			await removeBy(api, how, "D", "rec.m");
			expect(await fn(api)).toBe("host");
		}
	);

	it.each(REMOVE_VARIANTS)(
		"removing a re-used id answers the add that took the slot before it (merge-replace, %s)",
		async (_label, how) => {
			api = await slothlet({ ...config, base: BASE, silent: true });
			await api.rec.m.fn();
			await api.rec.n.n;
			delete api.rec.m.fn;
			await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: MERGE_REPLACE });
			await removeBy(api, how, "C", "rec.m");
			await api.slothlet.api.add("rec.m", makeFn("E"), { id: "E", collision: MERGE_REPLACE });
			await api.slothlet.api.add("rec.m", makeFn("C2"), { id: "C", collision: MERGE_REPLACE });
			await removeBy(api, how, "C", "rec.m");
			expect(await fn(api)).toBe("E");
		}
	);

	it.each(REMOVE_VARIANTS)("removing a re-used id answers the add that took the slot before it (replace, %s)", async (_label, how) => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.rec.m.fn();
		await api.rec.n.n;
		delete api.rec.m.fn;
		await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: REPLACE });
		await removeBy(api, how, "C", "rec.m");
		await api.slothlet.api.add("rec.m", makeFn("E"), { id: "E", collision: MERGE_REPLACE });
		await api.slothlet.api.add("rec.m", makeFn("C2"), { id: "C", collision: REPLACE });
		await removeBy(api, how, "C", "rec.m");
		expect(await fn(api)).toBe("E");
	});

	it("removing an add that covers a delete after a reload answers gone, not the file's value", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.rec.m.fn();
		await api.rec.n.n;
		delete api.rec.m.fn;
		await api.slothlet.reload();
		await attempt(() => api.rec.m.other());
		await api.rec.n.n;
		await api.slothlet.api.add("rec.m.fn", () => "m1", { id: "m1", collision: MERGE });
		expect(`${await fn(api)} other ${await api.rec.m.other()}`).toBe("m1 other 1");
		await api.slothlet.api.remove("m1");
		expect(`${await fn(api)} other ${await api.rec.m.other()}`).toBe("gone other 1");
	});

	it("removing an add made over a deleted folder after a reload answers gone, not the file's value", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.rec.m.fn();
		await api.rec.n.n;
		delete api.rec.m.fn;
		await api.slothlet.reload();
		await attempt(() => api.rec.m.other());
		await api.rec.n.n;
		await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: MERGE_REPLACE });
		expect(`${await fn(api)} other ${await api.rec.m.other()}`).toBe("C other 1");
		await api.slothlet.api.remove("C");
		expect(`${await fn(api)} other ${await api.rec.m.other()}`).toBe("gone other 1");
	});

	it("removing an add over a host write that was made before a reload answers the host write again", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.rec.m.fn();
		await api.rec.n.n;
		delete api.rec.m.fn;
		api.rec.m.fn = () => "back";
		await api.slothlet.reload();
		await attempt(() => api.rec.m.other());
		await api.rec.n.n;
		expect(await fn(api)).toBe("back");
		await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: MERGE_REPLACE });
		expect(await fn(api)).toBe("C");
		await api.slothlet.api.remove("C");
		expect(await fn(api)).toBe("back");
	});

	it("removing an add over a host write that was made after a reload answers the host write again", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.rec.m.fn();
		await api.rec.n.n;
		delete api.rec.m.fn;
		await api.slothlet.reload();
		await attempt(() => api.rec.m.other());
		await api.rec.n.n;
		api.rec.m.fn = () => "back";
		await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: MERGE_REPLACE });
		expect(await fn(api)).toBe("C");
		await api.slothlet.api.remove("C");
		expect(await fn(api)).toBe("back");
	});

	it("removing the newest of two adds that cover a delete after a reload answers the next add in line, then gone", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.rec.m.fn();
		await api.rec.n.n;
		delete api.rec.m.fn;
		await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: MERGE_REPLACE });
		await api.slothlet.api.add("rec.m", makeFn("D"), { id: "D", collision: MERGE_REPLACE });
		await api.slothlet.reload();
		await attempt(() => api.rec.m.other());
		await api.rec.n.n;
		await removeBy(api, "id", "C", "rec.m");
		expect(await fn(api)).toBe("D");
		await api.slothlet.api.remove("D");
		expect(await fn(api)).toBe("gone");
	});

	it("removing an add over a delete a module made through self after a reload answers gone", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.rec.m.fn();
		await api.rec.n.n;
		await api.slothlet.api.add("p", ADDED, { id: "A" });
		await api.p.store.one();
		await api.p.store.take();
		await api.slothlet.reload();
		await api.p.store.one();
		expect(await old(api)).toBe("gone");
		await api.slothlet.api.add("p.store.old", () => "m1", { id: "m1", collision: MERGE });
		expect(await old(api)).toBe("m1");
		await api.slothlet.api.remove("m1");
		expect(await old(api)).toBe("gone");
		expect(await api.p.store.one()).toBe(1);
	});

	it("removing an add over a delete the host made in an added folder after a reload answers gone", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.rec.m.fn();
		await api.rec.n.n;
		await api.slothlet.api.add("p", ADDED, { id: "A" });
		await api.p.store.one();
		delete api.p.store.old;
		await api.slothlet.reload();
		await api.p.store.one();
		expect(await old(api)).toBe("gone");
		await api.slothlet.api.add("p.store.old", () => "m1", { id: "m1", collision: MERGE });
		expect(await old(api)).toBe("m1");
		await api.slothlet.api.remove("m1");
		expect(await old(api)).toBe("gone");
		expect(await api.p.store.one()).toBe(1);
	});

	it("removing an add over a delete a module made through self without a reload answers gone", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.rec.m.fn();
		await api.rec.n.n;
		await api.slothlet.api.add("p", ADDED, { id: "A" });
		await api.p.store.one();
		await api.p.store.take();
		expect(await old(api)).toBe("gone");
		await api.slothlet.api.add("p.store.old", () => "m1", { id: "m1", collision: MERGE });
		expect(await old(api)).toBe("m1");
		await api.slothlet.api.remove("m1");
		expect(await old(api)).toBe("gone");
		expect(await api.p.store.one()).toBe(1);
	});

	it("removing an add made over a deleted folder leaves the folder deleted", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		await api.rec.m.fn();
		await api.rec.n.n;
		delete api.rec.m;
		await api.slothlet.api.add("rec.m", makeFn("C"), { id: "C", collision: MERGE_REPLACE });
		expect(await fn(api)).toBe("C");
		await api.slothlet.api.remove("C");
		expect(api.rec.m).toBeUndefined();
	});
});
