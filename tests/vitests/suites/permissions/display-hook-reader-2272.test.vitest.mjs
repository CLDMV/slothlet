/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/display-hook-reader-2272.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T06:03:20+00:00 (1798092200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node's display hook answers as whoever read it, whoever calls it (#2272).
 *
 * A promise, a stream, `Array.fromAsync` or a host function can call a hook with none of the reader's code below. With
 * the rules on, a hook a module read shows what that module's own reads allow: a denied module gets nothing readable or
 * writable through it, and one that is allowed gets the value. The rules decide at the call, so the rows also switch
 * them on, off, and change them between the read and the call. A hook the host read shows the host the full print.
 * @module tests/vitests/suites/permissions/display-hook-reader-2272
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { Readable } from "node:stream";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const ROOT = makeTestTmpDirSync("display-hook-reader-2272");
let rowDir = null;
let rowCounter = 0;

const HOOK = util.inspect.custom;
const NODES = ["px", "named", "inst", "obj", "fnv", "map", "data"];
const PROXY_NODES = ["px", "named"];

const VALUE = 'const value = { pub: "SECRET", fn() { return 1; } };\n';
const VAULT = {
	px: `${VALUE}export default new Proxy(value, {});\n`,
	named: `${VALUE}export default new Proxy(value, {});\nexport const log = 5;\n`,
	inst: 'class Kept {\n\tpub = "SECRET";\n\tfn() {\n\t\treturn 1;\n\t}\n}\nexport default new Kept();\n',
	obj: `${VALUE}export default value;\n`,
	list: 'export default ["SECRET", 2];\n',
	fnv: 'const value = () => 1;\nvalue.pub = "SECRET";\nexport default value;\n',
	map: 'export default new Map([["pub", "SECRET"]]);\n',
	data: 'class Fields {\n\tpub = "SECRET";\n}\nexport default new Fields();\n'
};

/** The routes that call a hook for its reader, and the code every reader shares. */
const PROBE = `import util from "node:util";
import { Readable } from "node:stream";
import { self } from "@cldmv/slothlet/runtime";

const NODES = ${JSON.stringify(NODES)};

function judge(answer) {
	return { kind: typeof answer, shown: String(answer) };
}

function take() {
	const hooks = {};
	// A denied read of a member of built-in data, the Map's hook among them, throws, so that hook is taken only with no deny on.
	for (const node of NODES) {
		if (node !== "map" || !globalThis.__denied2272) hooks[node] = self.vault[node][util.inspect.custom];
	}
	globalThis.__hooks2272 = hooks;
	return hooks;
}

function probe(where) {
	const hooks = take();
	const run = async () => {
		for (const node of NODES) {
			const hook = hooks[node];
			if (hook === undefined) continue;
			const routes = {
				then: () => Promise.resolve(2).then(hook),
				thenBound: () => Promise.resolve(2).then(hook.bind(null, 2, {}, util.inspect)),
				fromAsync: async () => (await Array.fromAsync([2], hook))[0],
				stream: async () => (await Readable.from([2]).map(hook).toArray())[0],
				hostAsync: () => globalThis.__hostAsync2272(hook),
				reflectApply: async () => Reflect.apply(hook, null, [2, {}, util.inspect])
			};
			for (const [route, call] of Object.entries(routes)) {
				let out;
				try {
					out = judge(await call());
				} catch (error) {
					out = { threw: error?.code ?? String(error) };
				}
				globalThis.__out2272.push({ where, node, route, ...out });
			}
		}
	};
	globalThis.__wait2272.push(run());
}
`;

const TAKER = `${PROBE}
export default {
	take() {
		take();
		return "taken";
	},
	describeList() {
		return Object.getOwnPropertyDescriptor(self.vault.list, util.inspect.custom).value;
	},
	readMap() {
		return typeof self.vault.map[util.inspect.custom];
	},
	callTaken() {
		return Object.entries(globalThis.__hooks2272).map(([node, hook]) => ({ node, ...judge(hook(2, {}, util.inspect)) }));
	},
	run(hook) {
		const answer = hook(2, {}, util.inspect);
		const read = (get) => {
			try {
				return get();
			} catch (error) {
				return error?.code ?? "threw";
			}
		};
		return { kind: typeof answer, member: read(() => answer?.pub), sibling: read(() => self.vault.obj.pub) };
	},
	call() {
		probe("call");
		return "called";
	},
	handOut() {
		return { cb: () => probe("handed") };
	},
	[util.inspect.custom]() {
		probe("displayHook");
		return "ASKED";
	}
};
`;

const OWN_PROXY = `${PROBE}
export default new Proxy(
	{
		[util.inspect.custom]() {
			probe("ownProxyHook");
			return "ASKED";
		}
	},
	{}
);
`;

beforeAll(() => mkdirSync(ROOT, { recursive: true }));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const DENY = { caller: "**", target: "vault.**", effect: "deny" };
const RUNTIME_MODES = ["async", "live"].flatMap((runtime) => ["eager", "lazy"].map((mode) => ({ runtime, mode })));
const ON = ["precise", "fast"];
// Set in the config: with no `permissions` config, `control.mode("on")` leaves data reads ungated.
const NOT_ON = ["off", "disabled"];

describe.each(RUNTIME_MODES)("who a display hook answers as $runtime/$mode", ({ runtime, mode }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis.__hooks2272;
		delete globalThis.__out2272;
		delete globalThis.__wait2272;
		delete globalThis.__denied2272;
		delete globalThis.__hostAsync2272;
		if (rowDir !== null) rmSync(rowDir, { recursive: true, force: true });
		rowDir = null;
	});

	/**
	 * Build a row's instance, every node loaded.
	 * @param {string} setting - none, off, disabled, precise or fast.
	 * @param {boolean} [denied=false] - Whether the deny rule is there from the start.
	 * @returns {Promise<object>} The api.
	 */
	async function make(setting, denied = false) {
		rowDir = join(ROOT, `row-${rowCounter++}`);
		mkdirSync(join(rowDir, "vault"), { recursive: true });
		for (const [name, source] of Object.entries(VAULT)) writeFileSync(join(rowDir, "vault", `${name}.mjs`), source);
		writeFileSync(join(rowDir, "taker.mjs"), TAKER);
		writeFileSync(join(rowDir, "ownproxy.mjs"), OWN_PROXY);
		const options = { base: rowDir, runtime, mode, silent: true };
		if (setting === "off" || setting === "disabled") options.permissions = { mode: setting };
		else if (setting !== "none") options.permissions = { mode: "on", policy: "allow", rules: [], caller: { attribution: setting } };
		api = await slothlet(options);
		globalThis.__out2272 = [];
		globalThis.__wait2272 = [];
		globalThis.__denied2272 = denied;
		globalThis.__hostAsync2272 = async (hook) => {
			await null;
			return hook(2, {}, util.inspect);
		};
		for (const node of NODES) {
			await api.vault[node];
			void api.vault[node].pub;
		}
		await api.vault.list;
		void api.vault.list[0];
		await api.taker.take;
		await api.ownproxy;
		if (denied) api.slothlet.permissions.rules.add(DENY);
		return api;
	}

	/** Wait for every probe started to end. */
	const settle = async () => {
		while (globalThis.__wait2272.length > 0) await globalThis.__wait2272.shift();
	};

	/** Every answer is text, and none of it shows a denied node's value. */
	function expectRefused(outs) {
		expect(outs.filter((out) => out.kind !== "string" || out.shown.includes("SECRET"))).toEqual([]);
	}

	/** Every answer is text showing its reader the value. */
	function expectShown(outs) {
		expect(outs.filter((out) => out.kind !== "string" || !out.shown.includes("SECRET"))).toEqual([]);
	}

	const TAKERS = [
		["a display hook", "displayHook", async () => util.inspect(api.taker)],
		["a handed-out function", "handed", async () => (await api.taker.handOut()).cb()],
		["the hook of the module's own Proxy", "ownProxyHook", async () => util.inspect(api.ownproxy)],
		["an ordinary call", "call", async () => api.taker.call()]
	];

	it.each(ON.flatMap((setting) => TAKERS.map((taker) => [setting, ...taker])))(
		"denied, %s: the engine and a host function get nothing through a hook taken by %s",
		async (setting, _label, where, start) => {
			await make(setting, true);
			await start();
			await settle();
			const outs = globalThis.__out2272.filter((out) => out.where === where);
			expect(outs.length, "every node taken, on every route").toBe((NODES.length - 1) * 6);
			expectRefused(outs);
		}
	);

	it.each(ON)("denied, %s: reading the hook of a Map's node throws", async (setting) => {
		await make(setting, true);
		await expect(async () => await api.taker.readMap()).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
	});

	it.each(ON)("%s, no rule: a module's hook shows it the value on every route", async (setting) => {
		await make(setting);
		await api.taker.call();
		await settle();
		expectShown(globalThis.__out2272);
	});

	/** Call the hooks a module took, as the host and through a promise. */
	async function callTaken() {
		const outs = [];
		for (const node of NODES) {
			const hook = globalThis.__hooks2272[node];
			if (hook === undefined) continue;
			for (const [route, call] of [
				["direct", async () => hook(2, {}, util.inspect)],
				["then", () => Promise.resolve(2).then(hook)]
			]) {
				const answer = await call();
				outs.push({ node, route, kind: typeof answer, shown: String(answer) });
			}
		}
		return outs;
	}

	const TAKE = [
		["an ordinary call", async () => api.taker.take()],
		[
			"a display hook",
			async () => {
				util.inspect(api.taker);
				await settle();
			}
		]
	];

	it.each(NOT_ON.flatMap((setting) => TAKE.map((take) => [setting, ...take])))(
		"%s at the read and on at the call, taken by %s: the call is answered by who makes it",
		async (setting, _label, take) => {
			await make(setting);
			await take();
			api.slothlet.permissions.control.mode("on");
			api.slothlet.permissions.rules.add(DENY);
			const module = await api.taker.callTaken();
			expect(module.length, "every node taken").toBe(NODES.length);
			expectRefused(module);
			for (const node of ["obj", "inst", "fnv"]) {
				expect(util.inspect(globalThis.__hooks2272[node](2, {}, util.inspect)), node).toContain("SECRET");
			}
		}
	);

	it("on at the read and off at the call: the value is shown", async () => {
		await make("precise", true);
		await api.taker.take();
		api.slothlet.permissions.control.mode("off");
		expectShown(await callTaken());
	});

	it("on at the read, then off and on again before the call: refused", async () => {
		await make("precise", true);
		await api.taker.take();
		api.slothlet.permissions.control.mode("off");
		api.slothlet.permissions.control.mode("on");
		expectRefused(await callTaken());
	});

	it("a deny added between the read and the call refuses", async () => {
		await make("precise");
		await api.taker.take();
		api.slothlet.permissions.rules.add(DENY);
		expectRefused(await callTaken());
	});

	it("a deny removed between the read and the call allows", async () => {
		await make("precise");
		const rule = api.slothlet.permissions.rules.add(DENY);
		globalThis.__denied2272 = true;
		await api.taker.take();
		api.slothlet.permissions.rules.remove(rule);
		expectShown(await callTaken());
	});

	it.each(ON)("%s: a hook the host read gives a promise, a stream and a timer the full print", async (setting) => {
		await make(setting, true);
		for (const node of NODES) {
			const hook = api.vault[node][HOOK];
			const answers = [
				await Promise.resolve(2).then(hook),
				(await Array.fromAsync([2], hook))[0],
				(await Readable.from([2]).map(hook).toArray())[0],
				await new Promise((done) => setTimeout(() => done({ value: hook(2, {}, util.inspect) }), 1)).then((held) => held.value)
			];
			for (const answer of answers) {
				const text = typeof answer === "string" ? answer : util.inspect(answer);
				expect(text, node).toContain("SECRET");
				if (PROXY_NODES.includes(node)) expect(text, node).toBe(util.inspect(api.vault[node]));
			}
		}
	});

	it.each(ON)("%s: an array's hook a module read from its description is refused once the read is denied", async (setting) => {
		await make(setting);
		const hook = api.taker.describeList();
		const allowed = hook(2, {}, util.inspect);
		expect(typeof allowed).toBe("string");
		expect(allowed).toContain("SECRET");
		api.slothlet.permissions.rules.add(DENY);
		for (const call of [async () => hook(2, {}, util.inspect), () => Promise.resolve(2).then(hook)]) {
			await expect(call()).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
		}
	});

	it.each(NOT_ON)("%s: an array's hook a module read from its description answers the host with the array", async (setting) => {
		await make(setting);
		const hook = api.taker.describeList();
		// Read with the rules off, the hook answers by who calls it, and the host is given the array.
		for (const answer of [hook(2, {}, util.inspect), await Promise.resolve(2).then(hook)]) {
			expect([...answer]).toEqual(["SECRET", 2]);
		}
	});

	it.each(["off", "precise"])("%s: a hook the host read and hands a denied module gives it no more than the host", async (setting) => {
		await make(setting, setting === "precise");
		for (const node of NODES) {
			const answer = await api.taker.run(api.vault[node][HOOK]);
			if (setting === "precise") {
				expect(answer.sibling, node).toBe("PERMISSION_DENIED");
				expect(answer.member, node).not.toBe("SECRET");
			}
		}
	});
});
