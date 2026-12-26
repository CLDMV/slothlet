/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-folder-own-keys-function-names.test.vitest.mjs
 *	@Date: 2026-12-10T23:56:50-08:00 (1796975810)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T14:00:00-08:00 (1797112800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A lazy folder that has not loaded yet lists the members the scan knows, and nothing of the
 * function form it stands in as (#1293): `Object.getOwnPropertyNames` and `Reflect.ownKeys` answer the scan's
 * members alone, the same list eager gives and the same one the folder answers once it has loaded. The stand-in
 * target is a bound function whose own `length` and `name` are configurable, so listing without them breaks no
 * proxy invariant — and `in` still answers true for both (the target holds them; a `has` trap may over-report),
 * and a descriptor of either still answers the stand-in's, as a read does. A folder whose every scanned name is
 * the file it composes as its own module (Rule 8) or that has none, and a leaf file, keep the function form:
 * what they load as is not known until they load, and the loaded node may list `length` and `name` (a function's
 * own keys).
 *
 * @description
 * Every expected list is what plain JavaScript answers: the loaded folder's keys, taken off the lazy instance
 * after the load and off an eager instance of the same fixture.
 *
 * Fixtures: `api_tests/api_test_lazy_unloaded_write` (`holder.deep`, a folder of three files), and
 * `api_tests/api_test_lazy_folder_order` (`ns`, a folder whose scan holds files named `length` and `name`;
 * `ns.sub`, a subfolder of two files; `ns.e`, a folder that composes its single file as itself and loads as a
 * function; `ns.zeta`, a leaf file whose export is a function), and `api_tests/api_test_lazy_folder_self_file`
 * (`ns.w`, a self-named file beside another file; `ns.plug`, an `addapi` file beside another file; both load as
 * functions; `ns.plain`, two plain files, the namespace control).
 * @module tests/vitests/suites/lazy/lazy-folder-own-keys-function-names
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const WRITE_FIXTURE = path.resolve("api_tests/api_test_lazy_unloaded_write");
const ORDER_FIXTURE = path.resolve("api_tests/api_test_lazy_folder_order");
const SELF_FILE_FIXTURE = path.resolve("api_tests/api_test_lazy_folder_self_file");

const configs = ["async", "live"].map((runtime) => ({ runtime }));

/** The names `holder.deep` answers once it has loaded. */
const DEEP_MEMBERS = ["cfg", "ctx", "inner"];

describe.each(configs)("an unloaded lazy folder lists its members alone > $runtime", ({ runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("getOwnPropertyNames on a folder that has not loaded yet lists the scan's members, as eager does", async () => {
		api = await slothlet({
			api: { mutations: { freeze: true } },
			base: path.join(WRITE_FIXTURE, "base"),
			mode: "lazy",
			runtime,
			silent: true
		});
		await api.slothlet.api.add("holder", path.join(WRITE_FIXTURE, "holder"), { id: "holder" });
		expect(api.slothlet.node(api.holder.deep).materialized).toBe(false);
		expect(Object.getOwnPropertyNames(api.holder.deep).sort()).toEqual([...DEEP_MEMBERS].sort());
	});

	it("the folder answers the same list once it has loaded", async () => {
		api = await slothlet({
			api: { mutations: { freeze: true } },
			base: path.join(WRITE_FIXTURE, "base"),
			mode: "lazy",
			runtime,
			silent: true
		});
		await api.slothlet.api.add("holder", path.join(WRITE_FIXTURE, "holder"), { id: "holder" });
		await api.holder.deep.cfg;
		expect(Object.getOwnPropertyNames(api.holder.deep).sort()).toEqual([...DEEP_MEMBERS].sort());
	});

	it("a subfolder the parent has not loaded lists the scan's members alone", async () => {
		api = await slothlet({ api: { mutations: { freeze: true } }, base: ORDER_FIXTURE, mode: "lazy", runtime, silent: true });
		expect(api.slothlet.node(api.ns.sub).materialized).toBe(false);
		expect(Object.getOwnPropertyNames(api.ns.sub).sort()).toEqual(["a", "b"]);
	});

	it("a folder whose scan holds members named length and name lists them once, where the scan put them", async () => {
		api = await slothlet({ api: { mutations: { freeze: true } }, base: ORDER_FIXTURE, mode: "lazy", runtime, silent: true });
		expect(api.slothlet.node(api.ns).materialized).toBe(false);
		const names = Object.getOwnPropertyNames(api.ns);
		expect(names.filter((name) => name === "length" || name === "name").sort()).toEqual(["length", "name"]);
		expect(names.length).toBe(8);
	});

	it("in and the descriptors still answer the function form, as the stand-in holds them", async () => {
		api = await slothlet({
			api: { mutations: { freeze: true } },
			base: path.join(WRITE_FIXTURE, "base"),
			mode: "lazy",
			runtime,
			silent: true
		});
		await api.slothlet.api.add("holder", path.join(WRITE_FIXTURE, "holder"), { id: "holder" });
		// The target holds both (a bound function's own), so `in` answers true: a `has` trap must
		// never contradict a non-configurable key of its target, and answering true is always
		// allowed. The listing may omit them because the target reports both configurable.
		expect("length" in api.holder.deep).toBe(true);
		expect("name" in api.holder.deep).toBe(true);
		// A descriptor of either answers the stand-in's, as a read does (LIFECYCLE.md, "Module Type
		// Inspection": the node reads as the function it stands in as until it loads).
		const name = Object.getOwnPropertyDescriptor(api.holder.deep, "name");
		expect(typeof name?.value).toBe("string");
		const length = Object.getOwnPropertyDescriptor(api.holder.deep, "length");
		expect(typeof length?.value).toBe("number");
		// The enumerable listings never listed them: they are non-enumerable.
		expect(Object.keys(api.holder.deep).sort()).toEqual([...DEEP_MEMBERS].sort());
	});

	it("a folder that composes its single file as itself keeps the function form, and the loaded node lists it too", async () => {
		api = await slothlet({ api: { mutations: { freeze: true } }, base: ORDER_FIXTURE, mode: "lazy", runtime, silent: true });
		expect(api.slothlet.node(api.ns.e).materialized).toBe(false);
		// What it loads as is not known until it loads; the stand-in's own keys stand in for the
		// function's, which the loaded node (a function here) lists as eager does.
		expect(Object.getOwnPropertyNames(api.ns.e).sort()).toEqual(["length", "name"]);
		await api.ns.e;
		expect(Object.getOwnPropertyNames(api.ns.e).sort()).toEqual(["helper", "length", "name", "prototype"]);
	});

	it("a leaf file keeps the function form, and the loaded node lists it too", async () => {
		api = await slothlet({ api: { mutations: { freeze: true } }, base: ORDER_FIXTURE, mode: "lazy", runtime, silent: true });
		expect(api.slothlet.node(api.ns.zeta).materialized).toBe(false);
		// A file's export is not known until it loads (#1248): the stand-in's own keys stand in for
		// the loaded node's (a function's own here, #1230), which eager lists as well.
		expect(Object.getOwnPropertyNames(api.ns.zeta).sort()).toEqual(["length", "name"]);
		await api.ns.zeta;
		expect(Object.getOwnPropertyNames(api.ns.zeta).sort()).toEqual(["length", "name", "prototype"]);
	});

	it("a folder whose own file sits beside other members keeps the function form, as its loaded node is a function", async () => {
		const eager = await slothlet({ api: { mutations: { freeze: true } }, base: SELF_FILE_FIXTURE, mode: "eager", runtime, silent: true });
		const eagerKeys = {};
		for (const key of ["w", "plug", "plain"]) eagerKeys[key] = Object.getOwnPropertyNames(eager.ns[key]);
		expect(typeof eager.ns.w).toBe("function");
		expect(typeof eager.ns.plug).toBe("function");
		await eager.slothlet.shutdown();
		// Through a parent that has not loaded (the stand-in's listing), then through the loaded parent (the node's own).
		for (const parentLoaded of [false, true]) {
			api = await slothlet({ api: { mutations: { freeze: true } }, base: SELF_FILE_FIXTURE, mode: "lazy", runtime, silent: true });
			if (parentLoaded) await api.ns;
			for (const [key, member] of [
				["w", "other"],
				["plug", "more"]
			]) {
				expect(api.slothlet.node(api.ns[key]).materialized).toBe(false);
				// The self-named or `addapi` file makes the folder what it loads as, known only once it loads; the
				// listing keeps the function's own keys beside the member the scan knows, every one a key eager lists.
				const listed = Object.getOwnPropertyNames(api.ns[key]).sort();
				expect(listed).toEqual(["length", member, "name"].sort());
				expect(eagerKeys[key]).toEqual(expect.arrayContaining(listed));
			}
			expect(Object.getOwnPropertyNames(api.ns.plain).sort()).toEqual([...eagerKeys.plain].sort());
			await api.slothlet.shutdown();
			api = null;
		}
	});

	it("a reader that deletes name or length on a folder that loads as a namespace lists neither, as eager does", async () => {
		const eager = await slothlet({ api: { mutations: { freeze: true } }, base: SELF_FILE_FIXTURE, mode: "eager", runtime, silent: true });
		delete eager.ns.plain.name;
		delete eager.ns.plain.length;
		const expected = Object.getOwnPropertyNames(eager.ns.plain).sort();
		await eager.slothlet.shutdown();
		for (const parentLoaded of [false, true]) {
			api = await slothlet({ api: { mutations: { freeze: true } }, base: SELF_FILE_FIXTURE, mode: "lazy", runtime, silent: true });
			if (parentLoaded) await api.ns;
			const node = api.ns.plain;
			delete node.name;
			delete node.length;
			expect(api.slothlet.node(api.ns.plain).materialized).toBe(false);
			expect(Object.getOwnPropertyNames(node).sort()).toEqual(expected);
			await api.slothlet.shutdown();
			api = null;
		}
	});

	it("a reader's definition of name with the stand-in's own descriptor lists, as the loaded folder lists it", async () => {
		for (const parentLoaded of [false, true]) {
			api = await slothlet({ api: { mutations: { freeze: true } }, base: SELF_FILE_FIXTURE, mode: "lazy", runtime, silent: true });
			if (parentLoaded) await api.ns;
			const node = api.ns.plain;
			// The definition takes the stand-in's own value and attributes exactly, and the listing follows it at once.
			const own = Object.getOwnPropertyDescriptor(node, "name");
			const definition = { value: own.value, writable: own.writable, enumerable: false, configurable: true };
			Object.defineProperty(node, "name", definition);
			expect(api.slothlet.node(api.ns.plain).materialized).toBe(false);
			const listed = Object.getOwnPropertyNames(node).sort();
			// Plain JS: the namespace the folder loads as takes the definition as a member of its own.
			const eager = await slothlet({ api: { mutations: { freeze: true } }, base: SELF_FILE_FIXTURE, mode: "eager", runtime, silent: true });
			Object.defineProperty(eager.ns.plain, "name", definition);
			const expected = Object.getOwnPropertyNames(eager.ns.plain).sort();
			await eager.slothlet.shutdown();
			expect(listed).toEqual(expected);
			await api.ns.plain;
			expect(Object.getOwnPropertyNames(api.ns.plain).sort()).toEqual(expected);
			await api.slothlet.shutdown();
			api = null;
		}
	});

	it("a reader's definition that fixes length on a folder that loads as a namespace lists it, as eager does", async () => {
		const definition = { value: 3, writable: false, enumerable: false, configurable: false };
		const eager = await slothlet({ api: { mutations: { freeze: true } }, base: SELF_FILE_FIXTURE, mode: "eager", runtime, silent: true });
		Object.defineProperty(eager.ns.plain, "length", definition);
		const expected = Object.getOwnPropertyNames(eager.ns.plain).sort();
		await eager.slothlet.shutdown();
		for (const parentLoaded of [false, true]) {
			api = await slothlet({ api: { mutations: { freeze: true } }, base: SELF_FILE_FIXTURE, mode: "lazy", runtime, silent: true });
			if (parentLoaded) await api.ns;
			const node = api.ns.plain;
			Object.defineProperty(node, "length", definition);
			expect(api.slothlet.node(api.ns.plain).materialized).toBe(false);
			expect(Object.getOwnPropertyNames(node).sort()).toEqual(expected);
			await api.slothlet.shutdown();
			api = null;
		}
	});
});
