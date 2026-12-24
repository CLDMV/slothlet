/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/smart-flattening/instance-detached-method.test.vitest.mjs
 *	@Date: 2026-12-23T12:00:00-08:00 (1798056000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:00:00-08:00 (1798056000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A method taken off a class instance's node has no `this`, as in plain JavaScript (#2343).
 *
 * The same class instance is exported alone, beside a named export, and in a folder of its own name. Each call below
 * is made on the node and on a plain instance of the same class, and the node answers what the plain instance answers:
 * a method taken off by destructuring or a read, passed to `map`, taken off by a module, called by a module through
 * another, and called inside a run throws a TypeError; a method that uses no `this` and an arrow field work; a `this`
 * the caller gives (`call`, `bind`, a method of another object, a timer, an emitter) is the one the method gets. An
 * emitter instance's `on` taken off the node throws, and a plain object default's method has no `this`.
 * @module tests/vitests/suites/smart-flattening/instance-detached-method
 */

import { EventEmitter } from "node:events";
import { resolve } from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_2343_detached_method");
const NODES = ["named", "alone", "folder"];
const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [undefined, { policy: "allow", rules: [] }].map((permissions) => ({ mode, runtime, permissions })))
);

/** The plain instance of the fixtures' class. */
function makeTwin() {
	class Counter {
		#step = 2;
		n = 1;
		name = "inst";
		arrow = () => 9;
		add() {
			return (this.n += this.#step);
		}
		one() {
			return 7;
		}
		tag() {
			const seen = this === undefined ? "none" : `${this.constructor.name}:${this.name}`;
			globalThis.__detached2343?.(seen);
			return seen;
		}
	}
	return new Counter();
}

/** What a call answers: its value, or the name of what it threw. */
async function outcome(call) {
	try {
		return await call();
	} catch (error) {
		return `threw ${error?.name}`;
	}
}

/** What a method handed to a timer, or registered on an emitter, runs as: the receiver it saw. */
function seenBy(start) {
	return new Promise((done) => {
		globalThis.__detached2343 = done;
		start();
	});
}

describe.each(CONFIGS)("a method taken off a class instance's node — $mode/$runtime/$permissions", ({ mode, runtime, permissions }) => {
	let api;

	const load = async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		for (const name of [...NODES, "bus", "busalone", "obj", "user", "relay"]) await api[name].___materialize?.();
	};

	afterEach(async () => {
		delete globalThis.__detached2343;
		await api?.shutdown();
		api = undefined;
	});

	describe.each(NODES)("%s", (node) => {
		it("has no `this` when taken off by destructuring or by a read", async () => {
			await load();
			const twin = makeTwin();
			const expected = await outcome(() => {
				const { add } = twin;
				return add();
			});
			expect(expected).toBe("threw TypeError");
			expect(
				await outcome(() => {
					const { add } = api[node];
					return add();
				})
			).toBe(expected);
			expect(
				await outcome(() => {
					const add = api[node].add;
					return add();
				})
			).toBe(expected);
			expect(await outcome(() => [1].map(api[node].add))).toBe(await outcome(() => [1].map(twin.add)));
		});

		it("still runs on the node when called on it", async () => {
			await load();
			expect(await api[node].add()).toBe(3);
			expect(await api[node].add()).toBe(5);
		});

		it("has no `this` when a module takes it off, calls it through another module, or is handed it", async () => {
			await load();
			for (const call of [
				() => api.user.detach(node),
				() => api.user.mapped(node),
				() => api.relay.detach(node),
				() => api.user.handOver(node),
				() => api.slothlet.context.run({}, () => api.user.detach(node)),
				() =>
					api.slothlet.context.run({}, () => {
						const { add } = api[node];
						return add();
					})
			])
				expect(await outcome(call)).toBe("threw TypeError");
		});

		it("works for a method that uses no `this` and for an arrow field", async () => {
			await load();
			const { one, arrow } = api[node];
			expect([await one(), await arrow()]).toEqual([7, 9]);
			expect(await api.user.plain(node)).toBe("7|9");
		});

		it("gives the method the `this` the caller gives", async () => {
			await load();
			const twin = makeTwin();
			const holder = (tag) => ({ name: "holder", m: tag });
			const shapes = [
				(x) => x.tag.call({ name: "given" }),
				(x) => x.tag.bind({ name: "bound" })(),
				(x) => holder(x.tag).m(),
				(x) => x.tag()
			];
			for (const shape of shapes) expect(await outcome(() => shape(api[node]))).toBe(await outcome(() => shape(twin)));
			expect(await seenBy(() => setTimeout(api[node].tag, 0))).toBe(await seenBy(() => setTimeout(twin.tag, 0)));
			const emitter = new EventEmitter();
			expect(
				await seenBy(() => {
					emitter.on("e", api[node].tag);
					emitter.emit("e");
				})
			).toBe(
				await seenBy(() => {
					emitter.on("e2", twin.tag);
					emitter.emit("e2");
				})
			);
		});
	});

	it.each(["bus", "busalone"])("an emitter instance's `on` taken off %s has no `this`", async (node) => {
		await load();
		const expected = await outcome(() => {
			const { on } = new EventEmitter();
			return on("x", () => {});
		});
		expect(expected).toBe("threw TypeError");
		expect(
			await outcome(() => {
				const { on } = api[node];
				return on("x", () => {});
			})
		).toBe(expected);
		expect(await outcome(() => api[node].on("x", () => {}))).not.toBe(expected);
	});

	it("a plain object default's method has no `this`, as for the plain object", async () => {
		await load();
		const twin = {
			m() {
				return this === undefined ? "none" : "has";
			}
		};
		const { m: twinM } = twin;
		const { m } = api.obj;
		expect(await m()).toBe(twinM());
	});
});
