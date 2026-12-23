/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/context-diagnostics-members.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:00:00-08:00 (1798012800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What `context.diagnostics()` hands back of the context (#2034): copies of plain objects and arrays, made
 * member by member as each is defined.
 *
 * @description
 * A getter on an object in the context is carried over to the copy and never run, and a getter that throws doesn't make
 * the call throw. Symbol keys and non-enumerable members stay. An api node held in the context, and any other object the
 * language or slothlet owns the shape of (a class instance), comes back as it is. A write through the copy doesn't reach
 * the context.
 *
 * @module tests/vitests/suites/context/context-diagnostics-members
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_namespace_read_only_shapes");
const MARK = Symbol("mark");

describe.each(["async", "live"])("context.diagnostics() copies the context by descriptor > %s", (runtime) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	const load = async () => {
		api = await slothlet({ base: path.join(DIR, "base"), runtime, silent: true, diagnostics: true });
	};

	it("carries a getter over without running it, and answers when a getter throws", async () => {
		await load();
		let runs = 0;
		const held = {
			get counted() {
				runs++;
				return 1;
			},
			get boom() {
				throw new Error("must not run");
			}
		};
		api.slothlet.context.set("held", held);
		const result = api.slothlet.context.diagnostics();
		expect(runs).toBe(0);
		const counted = Object.getOwnPropertyDescriptor(result.context.held, "counted");
		const boom = Object.getOwnPropertyDescriptor(result.context.held, "boom");
		expect(typeof counted.get).toBe("function");
		expect(typeof boom.get).toBe("function");
		expect(runs).toBe(0);
	});

	it("keeps symbol keys and non-enumerable members", async () => {
		await load();
		const held = { shown: 1, [MARK]: "symbol" };
		Object.defineProperty(held, "hidden", { value: "hidden", enumerable: false, writable: true, configurable: true });
		api.slothlet.context.set("held", held);
		const copy = api.slothlet.context.diagnostics().context.held;
		expect(copy).not.toBe(held);
		expect(copy[MARK]).toBe("symbol");
		expect(Object.getOwnPropertyDescriptor(copy, "hidden")).toMatchObject({ value: "hidden", enumerable: false });
		expect(copy.shown).toBe(1);
	});

	it("hands an api node and a class instance back as they are", async () => {
		await load();
		class Held {
			value = 1;
		}
		const instance = new Held();
		api.slothlet.context.set({ node: api.reader, instance, nested: { node: api.reader, list: [api.reader, instance] } });
		const { context } = api.slothlet.context.diagnostics();
		expect(context.node).toBe(api.reader);
		expect(context.instance).toBe(instance);
		expect(context.nested.node).toBe(api.reader);
		expect(context.nested.list[0]).toBe(api.reader);
		expect(context.nested.list[1]).toBe(instance);
	});

	it("copies plain objects and arrays all the way down, so a write through the copy doesn't reach the context", async () => {
		await load();
		const held = { n: 1, inner: { n: 2 }, list: [{ n: 3 }] };
		api.slothlet.context.set("held", held);
		const copy = api.slothlet.context.diagnostics().context.held;
		copy.n = 10;
		copy.inner.n = 20;
		copy.list[0].n = 30;
		expect(held).toEqual({ n: 1, inner: { n: 2 }, list: [{ n: 3 }] });
		const cyclic = { name: "c" };
		cyclic.self = cyclic;
		api.slothlet.context.set("cyclic", cyclic);
		const again = api.slothlet.context.diagnostics().context.cyclic;
		expect(again.self).toBe(again);
		expect(again).not.toBe(cyclic);
	});
});
