/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/smart-flattening/instance-default-named-exports.test.vitest.mjs
 *	@Date: 2026-12-23T11:00:00-08:00 (1798052400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T17:18:07-08:00 (1798075087)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance a file exports by default answers the same with named exports beside it as alone.
 *
 * A named export beside a default class instance composes the two onto one node. The instance's members keep what they
 * have on a node over the instance alone: a rule on a member, or below it, holds for its reads and calls (#2343, #2159);
 * a write below a member in a full run stays in the run (#2344); a print shows the class, its function members and its
 * repeats as the plain instance prints them, without what the reader may not read (#2070, #2161, #2162, #2346); and a
 * definition, a prototype change and a deletion land on the instance. The host reads an underscore member the instance
 * holds as the plain instance answers it, and is refused an underscore export beside it (#1915). The same holds for an
 * instance in a folder of its own name, alone or beside a sibling file, and composing the node leaves the instance as
 * the module made it. The same rows run on the instance exported alone. A call a method of the instance makes, and a
 * call made by code below one of its members, comes from the instance's node.
 * @module tests/vitests/suites/smart-flattening/instance-default-named-exports
 */

import util from "node:util";
import { resolve } from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_2343_instance_named_exports");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const NODES = ["ns", "data", "folder", "beside", "only"];

/** The plain instance the fixtures hold. */
function makeTwin() {
	class C {
		constructor() {
			this.v = "SECRET";
			this.box = { pw: "P" };
			this.fn = () => 1;
			this.fn.extra = "E";
			this.fn.data = { pw: "F" };
		}
	}
	return new C();
}

describe.each(CONFIGS)("a default class instance beside named exports — $mode/$runtime", ({ mode, runtime }) => {
	let api;

	const start = async (targets = [], privacy = {}) => {
		const rules = targets.map((target) => ({ caller: "other.**", target, effect: "deny" }));
		await api?.shutdown();
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { policy: "allow", rules, ...privacy } });
		return api;
	};

	const load = async (targets = [], privacy = {}) => {
		await start(targets, privacy);
		for (const name of [...NODES, "cycle"]) await api[name].___materialize?.();
		return api;
	};

	afterEach(async () => {
		await api?.shutdown();
		api = undefined;
	});

	describe.each(NODES)("%s", (node) => {
		// A lazy folder with a sibling file misses a deny on a member's exact path whatever the default is (#1494).
		const targets = mode === "lazy" && node === "beside" ? ["box.pw", "box.**"] : ["box.pw", "box", "box.**"];
		it.each(targets)("a deny on %s holds for a read below the instance's object member (#2343)", async (target) => {
			await load([`${node}.${target}`]);
			expect(await api.other.read(`${node}.box.pw`)).toBe("PERMISSION_DENIED");
			expect(await api.other.read(`${node}.v`)).toBe("SECRET");
		});

		it("a deny below a function member holds for data it holds (#2343)", async () => {
			await load([`${node}.fn.data.pw`]);
			expect(await api.other.read(`${node}.fn.data.pw`)).toBe("PERMISSION_DENIED");
			expect(await api.other.read(`${node}.fn.extra`)).toBe("E");
		});

		it.each(["fn", "fn:call"])("a deny on %s refuses the call of the function member (#2159)", async (target) => {
			await load([`${node}.${target}`]);
			expect(await api.other.call(`${node}.fn`)).toBe("PERMISSION_DENIED");
		});

		it("the function member answers a caller no rule names (#2159)", async () => {
			await load();
			expect(await api.other.call(`${node}.fn`)).toBe(1);
		});

		it("a write below an object member in a full run stays in the run (#2344)", async () => {
			await load();
			const inside = await api.slothlet.context.run({}, () => api.other.write(`${node}.box`, "pw", "RUN"));
			expect(inside).toBe("RUN");
			expect(api[node].box.pw).toBe("P");
			expect(await api.other.read(`${node}.box.pw`)).toBe("P");
		});

		it("a function member prints as the plain instance's, read directly and in the node's print (#2070, #2161)", async () => {
			await load();
			const plain = util.inspect(makeTwin().fn);
			const inRun = await api.slothlet.context.run({}, () => api.other.print(`${node}.fn`, 2));
			for (const text of [util.inspect(api[node].fn), await api.other.print(`${node}.fn`, 2), inRun]) expect(text).toBe(plain);
			const line = "fn: [Function (anonymous)] { extra: 'E', data: { pw: 'F' } }";
			expect(util.inspect(makeTwin(), { depth: 6 })).toContain(line);
			const nodeInRun = await api.slothlet.context.run({}, () => api.other.print(node, 6));
			for (const text of [util.inspect(api[node], { depth: 6 }), await api.other.print(node, 6), nodeInRun]) expect(text).toContain(line);
		});

		it("the node prints under its class's name, for the host, a module and a run (#2162)", async () => {
			await load();
			const inRun = await api.slothlet.context.run({}, () => util.inspect(api[node]));
			for (const text of [util.inspect(api[node]), await api.other.print(node, 2), inRun]) expect(text.startsWith("C {")).toBe(true);
		});

		it("one object member reads as one node", async () => {
			await load();
			expect(api[node].box).toBe(api[node].box);
		});

		it("the host reads and calls an underscore member the instance holds, the node's first read included (#1915)", async () => {
			await start();
			expect(await api[node]._key).toBe("K");
			await load();
			expect(api[node]._key).toBe("K");
			expect(api[node]._sum(2)).toBe(3);
			expect(Object.keys(api[node])).toContain("_key");
			expect(util.inspect(api[node])).toContain("_key: 'K'");
		});

		it("composing the node leaves the instance as the module made it, and the host's own write lands on it", async () => {
			await load();
			const made = ["v", "_key", "box", "fn"];
			expect(await api[node].ownKeys()).toEqual(made);
			api[node].added = { x: 1 };
			expect(await api[node].ownKeys()).toEqual([...made, "added"]);
		});

		it("a definition, a prototype change and a deletion land on the instance", async () => {
			await load();
			Object.defineProperty(api[node], "v", { value: "DEFINED" });
			expect(await api[node].read()).toBe("DEFINED");
			const proto = { inherited: 1 };
			expect(Reflect.setPrototypeOf(api[node], proto)).toBe(true);
			expect(Object.getPrototypeOf(api[node])).toBe(proto);
			delete api[node].box;
			expect("box" in api[node]).toBe(false);
			await api.slothlet.api.reload(node);
			expect("box" in api[node]).toBe(false);
		});
	});

	it("an underscore export beside the instance is the module's private member: refused to the host unless private.host allows it (#1915)", async () => {
		await start();
		await expect((async () => api.ns._limit)()).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
		await load();
		expect(() => api.ns._limit).toThrow(expect.objectContaining({ code: "PERMISSION_DENIED" }));
		expect(await api.other.read("ns._limit")).toBe(3);
		await load([], { private: { host: "allow" } });
		expect(api.ns._limit).toBe(3);
	});

	it("an underscore member stays the module's to another module, whatever stands beside the instance (#1915)", async () => {
		await load();
		await api.slothlet.api.add("apart", resolve(BASE, "other.mjs"));
		for (const node of NODES) expect(await api.apart.read(`${node}._key`)).toBe("PERMISSION_DENIED");
	});

	it("a sibling file composed beside the instance answers on the node", async () => {
		await load();
		expect(await api.beside.sib()).toBe("sib");
	});

	it("a print leaves a denied member out wherever the instance appears in it (#2346)", async () => {
		await load(["cycle.v"]);
		const text = await api.other.print("cycle", 6);
		expect(text).toContain("me: C {");
		expect(text).not.toContain("SECRET");
	});

	it("a repeated instance prints as one, at any depth, for the host and the host in a run (#2346)", async () => {
		await load();
		const inRun = await api.slothlet.context.run({}, () => util.inspect(api.cycle, { depth: null }));
		for (const text of [util.inspect(api.cycle, { depth: null }), inRun]) {
			expect(text.startsWith("<ref *1> C {")).toBe(true);
			expect(text.match(/\[Circular \*1\]/g)).toHaveLength(2);
			expect(text.match(/SECRET/g)).toHaveLength(1);
		}
	});
});

describe.each(CONFIGS)("whom the calls of an instance's methods come from — $mode/$runtime", ({ mode, runtime }) => {
	const CALLERS = resolve("api_tests/api_test_2343_instance_caller");
	let api;

	const load = async (rules = []) => {
		api = await slothlet({ base: CALLERS, mode, runtime, silent: true, permissions: { policy: "allow", rules } });
		for (const name of ["named", "folder", "beside", "hop"]) await api[name].___materialize?.();
	};

	afterEach(async () => {
		await api?.shutdown();
		api = undefined;
	});

	it.each(["named", "folder", "beside"])(
		"a call a method of %s makes comes from the instance's node, before and after an await",
		async (node) => {
			await load();
			expect(await api[node].ask()).toBe(node);
			expect(await api[node].later()).toBe(`${node}|${node}`);
			expect(await api[node].tools.ask()).toBe(node);
			expect(await api.user.use(node, "ask")).toBe(node);
			expect(await api.user.use(node, "later")).toBe(`${node}|${node}`);
			expect(await api.user.useTools(node)).toBe(node);
		}
	);

	it.each(["named", "folder", "beside"])("a deny naming %s's node as the caller refuses the call its method makes", async (node) => {
		await load([{ caller: node, target: "hop.target", effect: "deny" }]);
		for (const call of [() => api[node].ask(), () => api[node].later(), () => api.user.use(node, "ask")])
			await expect((async () => call())()).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
	});

	it("a method returning this answers another file the node it was called on, one folder down too", async () => {
		await load();
		for (const name of ["shelf", "alone"]) {
			await api.nest[name].___materialize?.();
			expect(await api.user.echo(name), name).toEqual({ called: true, applied: true, kept: 42 });
		}
	});
});
