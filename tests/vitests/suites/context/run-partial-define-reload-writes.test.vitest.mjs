/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-partial-define-reload-writes.test.vitest.mjs
 *	@Date: 2026-12-28T00:05:24-08:00 (1798445124)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T00:49:18-08:00 (1798447758)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A partial run with no tree of its own shares a module's data, so in lazy mode too a write it makes on a
 * class instance, or a deletion below an array element, is read after a reload the run makes, in the run and on the
 * instance. The plain object a write is made on as well gives the expected answer.
 *
 * Fixture (written at run time): `api/tree/first/a.mjs` builds `api.tree.first`.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-partial-define-reload-writes");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "tree", "first"), { recursive: true });
	writeFileSync(path.join(BASE, "tree", "first", "a.mjs"), "export const a = 1;\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/** A class whose instances hold data of their own and inherit a method. */
class Service {
	n = 1;
	o = { a: 1 };
	get() {
		return this.n;
	}
}

/**
 * The module's export, fresh for every instance.
 * @returns {object} The export.
 */
const content = () => ({
	default: () => 1,
	list: [1, { c: 1 }],
	items: [new Service()],
	inst: new Service(),
	deep: { inst: new Service() }
});

/**
 * What a service answers.
 * @param {Service} value - The service, or a run's view of it.
 * @returns {Array<*>} Its data, its method's answer and whether it still is one.
 */
const service = (value) => [value.n, value.o.a, value.get(), value instanceof Service];

const READ = {
	list: (m) => [Array.isArray(m.list), m.list.length, m.list[0], m.list[1].c],
	items: (m) => [m.items.length, ...service(m.items[0])],
	inst: (m) => service(m.inst),
	deep: (m) => service(m.deep.inst)
};

const WRITES = [
	["list", "a deletion below an element", (m) => delete m.list[1].c],
	["items", "a write on an instance in an array", (m) => (m.items[0].n = 9)],
	["inst", "a write on an instance", (m) => (m.inst.n = 9)],
	["deep", "a write on an instance in an object", (m) => (m.deep.inst.n = 9)]
];

describe.each(["async", "live"])("lazy/%s/partial: a reload a run makes of a module at a path of its own", (runtime) => {
	it.each(WRITES)("keeps %s after %s, written with no tree of the run's own", async (name, _label, change) => {
		const plain = content();
		change(plain);
		const expected = READ[name](plain);
		const api = await slothlet({
			base: BASE,
			mode: "lazy",
			runtime,
			silent: true,
			scope: { isolation: "partial" },
			api: { collision: { mode: { initial: "merge", api: "merge-replace" } } }
		});
		await api.tree.first;
		await api.slothlet.api.add("tree.first.fr", content(), { id: "M" });
		await api.slothlet.context.run.self({}, async (view) => {
			change(view.tree.first.fr);
			for (const target of ["M", "tree.first.fr"]) {
				await view.slothlet.api.reload(target);
				await view.tree.first.fr;
				expect(READ[name](view.tree.first.fr)).toEqual(expected);
			}
		});
		expect(READ[name](await api.tree.first.fr)).toEqual(expected);
		await api.slothlet.shutdown();
	});
});
