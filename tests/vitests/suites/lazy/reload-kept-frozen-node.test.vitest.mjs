/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-kept-frozen-node.test.vitest.mjs
 *	@Date: 2026-12-13T18:00:00-08:00 (1797213600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T18:00:00-08:00 (1797213600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A frozen or sealed node kept across a reload keeps the object it was (#1302): a reload of its parent,
 * of a base module's folder or of a module mounted with `api.add`, leaves a kept reference to a frozen or sealed
 * leaf, to the folder above it, or to the folder above that, answering as the same steps answer on an eager twin
 * built from the same files — never a throw, never the fresh file where eager keeps the old one.
 * @module tests/vitests/suites/lazy/reload-kept-frozen-node
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-kept-frozen-node");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mount");
const LEAF = "d1/d2/leaf.mjs";
const V1 = 'export function f() {\n\treturn "v1";\n}\n';
const V2 = 'export function f() {\n\treturn "v2";\n}\n';

/**
 * Write the leaf's file in the base module's `m` folder and in the mount.
 * @param {string} content - The file's content.
 * @returns {void}
 */
function writeLeaf(content) {
	for (const root of [path.join(BASE, "m"), MOUNT]) {
		mkdirSync(path.dirname(path.join(root, LEAF)), { recursive: true });
		writeFileSync(path.join(root, LEAF), content);
	}
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	writeLeaf(V1);
	mkdirSync(path.join(ROOT, "empty"), { recursive: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Run an async step and report its outcome.
 * @param {function(): Promise<*>} step - The step.
 * @returns {Promise<*>} What it answered, or the error's constructor name.
 */
async function attempt(step) {
	try {
		return await step();
	} catch (error) {
		return error?.constructor?.name ?? String(error);
	}
}

const CONFIGS = [
	{ mode: "lazy", runtime: "async", name: "lazy async" },
	{ mode: "lazy", runtime: "live", name: "lazy live" }
];

describe.each(CONFIGS)("a frozen or sealed node kept across a reload keeps the object it was (#1302) > $name", ({ mode, runtime }) => {
	/** @type {object[]} The apis a row opened. */
	let opened = [];

	afterEach(async () => {
		for (const instance of opened) await instance.slothlet.shutdown();
		opened = [];
		writeLeaf(V1);
	});

	/**
	 * Load an api whose `m` is the base module's folder or a module mounted with api.add.
	 * @param {string} kind - "base" or "mount".
	 * @param {string} instanceMode - "lazy" or "eager".
	 * @returns {Promise<object>} The api.
	 */
	async function open(kind, instanceMode) {
		const instance = await slothlet({
			base: kind === "base" ? BASE : path.join(ROOT, "empty"),
			mode: instanceMode,
			runtime,
			api: { mutations: { freeze: true } },
			silent: true
		});
		opened.push(instance);
		if (kind === "mount") await instance.slothlet.api.add("m", MOUNT);
		return instance;
	}

	/**
	 * Keep d1, d2 and the leaf of an api, each loaded, and freeze or seal one of them. The nodes are read again once
	 * they have loaded: what is held is the node itself, the object eager mode's kept reference is (a stand-in held from
	 * before the load follows its path, which is another contract).
	 * @param {object} instance - The api.
	 * @param {string} how - "freeze" or "seal".
	 * @param {string} at - The node that is fixed: "d1", "d2" or "leaf".
	 * @returns {Promise<{refs: object, fixed: *}>} The kept references and the outcome of fixing the node.
	 */
	async function keep(instance, how, at) {
		const refs = { d1: instance.m.d1, d2: instance.m.d1.d2, leaf: instance.m.d1.d2.leaf };
		await refs.d1;
		await refs.d2;
		await refs.leaf;
		const held = { d1: instance.m.d1, d2: instance.m.d1.d2, leaf: instance.m.d1.d2.leaf };
		const fixed = await attempt(async () => {
			Object[how](held[at]);
			return Object.isFrozen(held[at]) || Object.isSealed(held[at]);
		});
		// A change through the node's own traps is made on the next turn.
		await new Promise((resolve) => setTimeout(resolve, 20));
		return { refs: held, fixed };
	}

	/**
	 * What each kept reference answers: the leaf's own call, and the leaf read down from d2 and from d1.
	 * @param {object} refs - The kept references.
	 * @returns {Promise<{leaf: *, d2: *, d1: *}>} The answers.
	 */
	async function answers(refs) {
		return {
			leaf: await attempt(async () => refs.leaf.f()),
			d2: await attempt(async () => refs.d2.leaf.f()),
			d1: await attempt(async () => refs.d1.d2.leaf.f())
		};
	}

	for (const kind of ["base", "mount"]) {
		for (const level of ["m", "m.d1"]) {
			for (const how of ["freeze", "seal"]) {
				for (const at of ["leaf", "d2", "d1"]) {
					it(`${kind}: a ${how === "freeze" ? "frozen" : "sealed"} ${at} kept across a reload of ${level} answers as eager's does`, async () => {
						const instance = await open(kind, mode);
						const twin = await open(kind, "eager");
						const kept = await keep(instance, how, at);
						const twinKept = await keep(twin, how, at);
						expect(kept.fixed).toEqual(twinKept.fixed);
						writeLeaf(V2);
						await instance.slothlet.api.reload(level);
						await twin.slothlet.api.reload(level);
						const got = await answers(kept.refs);
						const want = await answers(twinKept.refs);
						expect(got).toEqual(want);
						// The node that is fixed keeps what it held: the file it was loaded from.
						if (at === "leaf") expect(got.leaf).toBe("v1");
					});
				}
			}
		}
	}
});
