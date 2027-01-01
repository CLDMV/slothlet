/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-held-value-node.test.vitest.mjs
 *	@Date: 2026-12-26T00:00:00-08:00 (1798272000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T17:29:46+00:00 (1798306186)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node a reload takes off the tree is taken back by its folder's next load (#1446).
 *
 * @description
 * A value member a reload parks is taken back when its folder's file still exports it: the record that held the node's
 * own plain value — a function, which the stack records as itself — parks with it, so the node a reference held to the
 * member answers is the one the folder's load fills again, and the held call reads the reloaded code. A class instance
 * the node is handed again keeps the prototype its class gives it, so its methods answer through the node.
 *
 * @module tests/vitests/suites/lazy/reload-held-value-node
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 120000 });

const RUNTIMES = ["async", "live"];

/** The function member's file, by the tag it answers and the members it carries. @param {string} tag @param {boolean} members @returns {string} */
function fnSource(tag, members) {
	const fn = `export function f() {\n\treturn "${tag}";\n}\n`;
	return members ? `${fn}f.mark = "m${tag}";\n` : fn;
}

/** The instance member's file, by the mark the instance answers. @param {string} mark @returns {string} */
function instSource(mark) {
	return `class K {\n\tconstructor() {\n\t\tthis.mark = "${mark}";\n\t}\n\tget() {\n\t\treturn this.mark;\n\t}\n}\nexport const inst = new K();\n`;
}

/**
 * Write the fixture: the member's file in ns, with a second file beside it so the member is not the folder's sole entry.
 * @param {string} root - The tree's root.
 * @param {string} source - The member's file's source.
 * @returns {void}
 */
function writeFixture(root, source) {
	mkdirSync(path.join(root, "ns"), { recursive: true });
	writeFileSync(path.join(root, "ns", "a.mjs"), source);
	writeFileSync(path.join(root, "ns", "b.mjs"), 'export const b = "b";\n');
}

/**
 * Open a lazy api on the fixture root, load the file node and hold the member.
 * @param {string} root - The tree's root.
 * @param {string} runtime - The runtime.
 * @param {"f"|"f_awaited"|"inst"} member - The member to hold, and whether it is awaited first.
 * @returns {Promise<{api: object, held: *, record: object}>} The api, the held reference and the ownership record.
 */
async function open(root, runtime, member) {
	const api = await slothlet({ base: root, mode: "lazy", runtime, silent: true });
	await api.ns.a;
	let held;
	if (member === "inst") held = await api.ns.a.inst;
	else held = member === "f_awaited" ? await api.ns.a.f : api.ns.a.f;
	const ownership = resolveWrapper(api.ns).____slothlet.handlers.ownership;
	const record = ownership.pathToModule.get(member === "inst" ? "ns.a.inst" : "ns.a.f");
	return { api, held, record };
}

/**
 * The record's value as a node, or null.
 * @param {object|undefined} record - The ownership record stack.
 * @returns {object|null} The node the record answers.
 */
function recordedNode(record) {
	const stack = record ?? [];
	return resolveWrapper(stack[stack.length - 1]?.value);
}

/**
 * The record's raw value.
 * @param {object|undefined} record - The ownership record stack.
 * @returns {*} What the record holds.
 */
function recordedValue(record) {
	const stack = record ?? [];
	return stack[stack.length - 1]?.value;
}

describe.each(RUNTIMES)("a held member function answers the code a reload gives (#1446) - lazy %s", (runtime) => {
	let api = null;
	let root = null;
	let record = null;
	let held = null;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
		record = null;
		held = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	it("the held call reads the reloaded code and the record holds the reloaded function as plain data", async () => {
		root = makeTestTmpDirSync("reload-held-value-node");
		writeFixture(root, fnSource("1", false));
		({ api, held, record } = await open(root, runtime, "f"));
		expect(await held()).toBe("1");
		writeFixture(root, fnSource("2", false));
		await api.slothlet.api.reload("ns");
		expect(await held()).toBe("2");
		expect(await api.ns.a.f()).toBe("2");
		// The record is plain data again, and answers the function the reload gives, as it holds the member's own value.
		expect(Object.getOwnPropertyDescriptor(record[record.length - 1], "value").get).toBeUndefined();
		expect(recordedNode(record)).toBe(null);
		expect(typeof recordedValue(record)).toBe("function");
	});

	it("awaiting the held function first reads the same", async () => {
		root = makeTestTmpDirSync("reload-held-value-node");
		writeFixture(root, fnSource("1", false));
		({ api, held, record } = await open(root, runtime, "f_awaited"));
		expect(await held()).toBe("1");
		writeFixture(root, fnSource("2", false));
		await api.slothlet.api.reload("ns");
		expect(await held()).toBe("2");
		expect(recordedNode(record)).toBe(null);
	});

	it("a function with members keeps them across the reload", async () => {
		root = makeTestTmpDirSync("reload-held-value-node");
		writeFixture(root, fnSource("1", true));
		({ api, held, record } = await open(root, runtime, "f"));
		expect(await held()).toBe("1");
		expect(held.mark).toBe("m1");
		writeFixture(root, fnSource("2", true));
		await api.slothlet.api.reload("ns");
		expect(await held()).toBe("2");
		expect(held.mark).toBe("m2");
		expect(recordedNode(record)).toBe(null);
	});

	it("a second reload answers the second edit", async () => {
		root = makeTestTmpDirSync("reload-held-value-node");
		writeFixture(root, fnSource("1", false));
		({ api, held, record } = await open(root, runtime, "f"));
		writeFixture(root, fnSource("2", false));
		await api.slothlet.api.reload("ns");
		writeFixture(root, fnSource("3", false));
		await api.slothlet.api.reload("ns");
		expect(await held()).toBe("3");
		expect(await api.ns.a.f()).toBe("3");
		expect(recordedNode(record)).toBe(null);
	});

	it("a reload of the api root takes the node back too", async () => {
		root = makeTestTmpDirSync("reload-held-value-node");
		writeFixture(root, fnSource("1", false));
		({ api, held, record } = await open(root, runtime, "f"));
		writeFixture(root, fnSource("2", false));
		await api.slothlet.api.reload(".");
		expect(await held()).toBe("2");
		expect(await api.ns.a.f()).toBe("2");
		expect(recordedNode(record)).toBe(null);
	});
});

describe.each(RUNTIMES)("a class instance a reload hands the node keeps its prototype (#1446) - lazy %s", (runtime) => {
	let api = null;
	let root = null;
	let record = null;
	let held = null;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
		record = null;
		held = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	it("a read before the reload keeps the instance's methods after it", async () => {
		root = makeTestTmpDirSync("reload-held-value-node");
		writeFixture(root, instSource("1"));
		api = await slothlet({ base: root, mode: "lazy", runtime, silent: true });
		await api.ns.a;
		await api.ns.a.inst;
		writeFixture(root, instSource("2"));
		await api.slothlet.api.reload("ns");
		const fresh = await api.ns.a.inst;
		expect(fresh.mark).toBe("2");
		expect(fresh.get()).toBe("2");
	});

	it("a held instance keeps its methods and answers the node the tree holds", async () => {
		root = makeTestTmpDirSync("reload-held-value-node");
		writeFixture(root, instSource("1"));
		({ api, held, record } = await open(root, runtime, "inst"));
		expect(held.mark).toBe("1");
		expect(held.get()).toBe("1");
		writeFixture(root, instSource("2"));
		await api.slothlet.api.reload("ns");
		const fresh = await api.ns.a.inst;
		expect(fresh.get()).toBe("2");
		expect(held.get()).toBe("2");
		expect(recordedNode(record)).toBe(resolveWrapper(fresh));
	});
});
