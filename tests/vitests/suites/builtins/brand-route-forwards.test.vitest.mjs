/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/brand-route-forwards.test.vitest.mjs
 *	@Date: 2026-12-01T00:10:17-08:00 (1796112617)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:20:45-08:00 (1796113245)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Views that stand for another front hand brand calls on as their member path does: argument 0 is the
 * view's own front only for a static that takes its receiver there, a `self` view over a version dispatcher answers
 * through the node the dispatcher resolves to, and a run's view hands back what a call through it would.
 *
 * @description
 * The registry's wrappers are installed for the suite (`acquire()`), as they are while an instance is up.
 * @module tests/vitests/suites/builtins/brand-route-forwards
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { enrollFront, forwardCall, UNHANDLED } from "#handlers/unified-wrapper/brand-record";

const ROOT = path.join(process.cwd(), "tmp", `brand-route-forwards-${process.pid}`);
const REGISTRY = Symbol.for("cldmv.slothlet.builtins");

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

let token;
beforeAll(() => {
	token = globalThis[REGISTRY].acquire();
	rmSync(ROOT, { recursive: true, force: true });
	write("api/base/base.mjs", ["export function ping() {", '\treturn "pong";', "}"]);
	write("owner/owner.mjs", ['export const store = new Map([["k", "v"], ["obj", { n: 1 }]]);']);
	write("v1/vstore.mjs", ['export default new Map([["k", "v1"]]);']);
	write("maker/maker.mjs", [
		"class Registry extends Map {",
		"\tlabel() {",
		'\t\treturn "registry";',
		"\t}",
		"}",
		'const registry = new Registry([["k", "v"]]);',
		"export function give() {",
		"\treturn registry;",
		"}"
	]);
	write("taker/taker.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export function take() {",
		"\tconst given = self.maker.give();",
		"\tlet brand;",
		"\ttry {",
		'\t\tbrand = Map.prototype.get.call(given, "k");',
		"\t} catch (error) {",
		'\t\tbrand = "threw:" + error.name;',
		"\t}",
		'\treturn { member: given.get("k"), brand, tag: Object.prototype.toString.call(given), size: given.size };',
		"}"
	]);
	write("reader/reader.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"export function viaDispatcher() {",
		"\tconst store = self.vstore;",
		'\treturn { member: store.get("k"), brand: Map.prototype.get.call(store, "k") };',
		"}"
	]);
});

afterAll(() => {
	globalThis[REGISTRY].release(token);
	rmSync(ROOT, { recursive: true, force: true });
});

describe("builtins > brand calls through views that stand for another front", () => {
	it("hands argument 0 on as given, except to a static that takes its receiver there", () => {
		const seen = [];
		const front = enrollFront(
			{},
			{},
			{
				answer: (key, args) => {
					seen.push([key, args[0]]);
					return "answered";
				}
			}
		);
		const view = {};
		expect(forwardCall(front, view, "Map.prototype.set", [view, 1])).toBe("answered");
		expect(forwardCall(front, view, "Map.prototype.has", [view])).toBe("answered");
		expect(forwardCall(front, view, "Atomics.store", [view, 0, 1])).toBe("answered");
		expect(seen[0]).toEqual(["Map.prototype.set", view]);
		expect(seen[1][1]).toBe(view);
		expect(seen[2][1]).toBe(front);
		expect(forwardCall({}, view, "Map.prototype.get", [])).toBe(UNHANDLED);
	});

	it("answers a brand call on a self view of a version dispatcher as its member path does", async () => {
		const api = await slothlet({ base: path.join(ROOT, "api"), silent: true });
		try {
			await api.slothlet.api.add("vstore", path.join(ROOT, "v1"), { version: { tag: "v1", default: true } });
			await api.slothlet.api.add("reader", path.join(ROOT, "reader"), { id: "reader" });
			const out = await api.reader.viaDispatcher();
			expect(out.member).toBe("v1");
			expect(out.brand).toBe(out.member);
		} finally {
			await api.shutdown();
		}
	});

	it("answers a brand call on a value another module hands over as its member path does", async () => {
		for (const permissions of [{}, { permissions: { mode: "on" } }]) {
			const api = await slothlet({ base: path.join(ROOT, "api"), silent: true, ...permissions });
			try {
				await api.slothlet.api.add("maker", path.join(ROOT, "maker"), { id: "maker" });
				await api.slothlet.api.add("taker", path.join(ROOT, "taker"), { id: "taker" });
				const out = await api.taker.take();
				expect(out.member).toBe("v");
				expect(out.brand).toBe(out.member);
				expect(out.tag).toBe("[object Map]");
				expect(out.size).toBe(1);
			} finally {
				await api.shutdown();
			}
		}
	});

	it("hands a run's brand call back as a call through the run's view does", async () => {
		const api = await slothlet({ base: path.join(ROOT, "api"), silent: true });
		try {
			await api.slothlet.api.add("owner", path.join(ROOT, "owner"), { id: "owner" });
			const out = await api.slothlet.context.run.self({}, (view) => {
				const store = view.owner.store;
				const brand = Map.prototype.get.call(store, "obj");
				const member = store.get("obj");
				brand.n = 5;
				member.n = 6;
				return { k: Map.prototype.get.call(store, "k"), kMember: store.get("k") };
			});
			expect(out.k).toBe(out.kMember);
			expect(api.owner.store.get("obj").n).toBe(1);
		} finally {
			await api.shutdown();
		}
	});
});
