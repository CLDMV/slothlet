/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/frame-reader-acts-for-caller-2397.test.vitest.mjs
 *	@Date: 2026-12-23T22:47:14-08:00 (1798094834)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T22:47:14-08:00 (1798094834)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A package's and Node's own frames act for the code that called them, where that code is told by its
 * frames (#2397).
 *
 * A module's print hook the host runs has no caller in the flow with `caller.capture` off, so its reads and calls are told
 * by the stack. A package's function and Node's own code standing between the module and the node are passed over to
 * the module that called them. The host's own use of the same calls is the host's.
 * @module tests/vitests/suites/permissions/frame-reader-acts-for-caller-2397
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import util from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const ROOT = makeTestTmpDirSync("frame-reader-acts-for-caller-2397");
let rowCounter = 0;

const DATA = '{ pub: "SECRET" }';
const VAULT = {
	plain: `export default { pub: "SECRET", data: ${DATA}, go() { return "CALLED"; } };\n`,
	fn: `const value = () => "CALLED";\nvalue.pub = "SECRET";\nvalue.data = ${DATA};\nexport default value;\n`,
	inst: `class Kept {\n\tpub = "SECRET";\n\tdata = ${DATA};\n\tgo() {\n\t\treturn "CALLED";\n\t}\n}\nexport default new Kept();\n`,
	px: `export default new Proxy({ pub: "SECRET", data: ${DATA}, go() { return "CALLED"; } }, {});\n`
};
const KINDS = Object.keys(VAULT);

/** A package's own code: what it does to what it is handed is done for whoever called it. */
const PACKAGE = `import util from "node:util";
export const read = (node) => node.pub;
export const apply = (target) => Reflect.apply(target, undefined, []);
export const write = (node) => {
	node.pub = "CHANGED";
};
export const show = (node) => util.inspect(node);
export const same = (node) => util.isDeepStrictEqual(node, { pub: "SECRET" });
export const deep = (levels, node) => (levels === 0 ? node.pub : deep(levels - 1, node));
`;

/** What each way of reaching a node gives, and whether anything came through. */
const PROBE = `
function attempt(run) {
	try {
		return run();
	} catch {
		return "refused";
	}
}
function ways(node, kind, shared, lent) {
	const target = () => (kind === "fn" ? node : node.go);
	return {
		"read by an imported package": attempt(() => shared.read(node)),
		"read by a handed package": attempt(() => lent.read(node)),
		"call by an imported package": attempt(() => shared.apply(target())),
		"call by a handed package": attempt(() => lent.apply(target())),
		"print by a package": attempt(() => shared.show(node)),
		"print by Node": attempt(() => util.inspect(node)),
		"compare by Node": attempt(() => util.isDeepStrictEqual(node.data, { pub: "SECRET" })),
		"compare by a package": attempt(() => shared.same(node.data)),
		"write by an imported package": attempt(() => shared.write(node)),
		"write by a handed package": attempt(() => lent.write(node))
	};
}
`;

const MODULE = `import util from "node:util";
import * as shared from "shared2397";
import { self } from "@cldmv/slothlet/runtime";
${PROBE}
export default {
	[util.inspect.custom]() {
		const want = globalThis.__want2397;
		if (want.levels !== undefined) globalThis.__got2397 = attempt(() => shared.deep(want.levels, self.vault.plain));
		else if (want.host) globalThis.__got2397 = globalThis.__host2397(want.kind);
		else globalThis.__got2397 = ways(self.vault[want.kind], want.kind, shared, globalThis.__lent2397);
		return "x";
	}
};
`;

/** The host's own file: the same ways, and a read of its own, run as the host's code. */
const HOST = `const util = require("node:util");
${PROBE}
exports.ways = ways;
exports.call = (api, kind, shared, lent) => ({ "read by the function itself": attempt(() => api.vault[kind].pub), ...ways(api.vault[kind], kind, shared, lent) });
`;

/** A value, or that it was refused. */
function attempt(run) {
	try {
		return run();
	} catch {
		return "refused";
	}
}

/** What came through: a value, a call that ran, a match. */
function through(got) {
	return Object.entries(got)
		.filter(([, out]) => out === true || (typeof out === "string" && (out.includes("SECRET") || out.includes("CALLED"))))
		.map(([way]) => way);
}

const SETUPS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [false, true].map((pending) => ({ mode, runtime, pending })))
);
const DENY = [{ caller: "mod.**", target: "vault.**", effect: "deny" }];
const POLICIES = {
	"allow with a deny": { policy: "allow", rules: DENY },
	"policy deny": { policy: "deny", rules: [] }
};
const RULED = [false, true].flatMap((capture) => Object.keys(POLICIES).flatMap((policy) => KINDS.map((kind) => [capture, policy, kind])));

beforeAll(() => mkdirSync(ROOT, { recursive: true }));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe.each(SETUPS)("who a package's or Node's code acts for ($mode/$runtime, pending $pending)", ({ mode, runtime, pending }) => {
	let api;
	let packages;
	let release;
	let waiting;
	let host;

	afterEach(async () => {
		release?.();
		await waiting;
		release = waiting = undefined;
		await api?.slothlet.shutdown();
		api = null;
		for (const name of ["__want2397", "__got2397", "__lent2397", "__host2397", "__release2397"]) delete globalThis[name];
	});

	/**
	 * Build a row's instance with every node loaded, and a call left waiting when the setup asks for one.
	 * @param {boolean} capture - `permissions.caller.capture`.
	 * @param {{policy: string, rules: object[]}} permissions - The policy and rules.
	 * @returns {Promise<void>}
	 */
	async function make(capture, permissions) {
		const dir = join(ROOT, `row-${rowCounter++}`);
		const write = (path, source) => {
			mkdirSync(dirname(join(dir, path)), { recursive: true });
			writeFileSync(join(dir, path), source);
		};
		for (const name of ["shared2397", "lent2397"]) {
			write(`node_modules/${name}/package.json`, `{"name":"${name}","version":"1.0.0","type":"module","exports":"./index.mjs"}`);
			write(`node_modules/${name}/index.mjs`, PACKAGE);
		}
		for (const [name, source] of Object.entries(VAULT)) write(`api/vault/${name}.mjs`, source);
		write("host.cjs", HOST);
		host = createRequire(import.meta.url)(join(dir, "host.cjs"));
		write("api/mod.mjs", MODULE);
		write("api/slow.mjs", "export default { wait() { return new Promise((done) => { globalThis.__release2397 = done; }); } };\n");
		packages = {
			shared: await import(pathToFileURL(join(dir, "node_modules/shared2397/index.mjs")).href),
			lent: await import(pathToFileURL(join(dir, "node_modules/lent2397/index.mjs")).href)
		};
		globalThis.__lent2397 = packages.lent;
		api = await slothlet({
			base: join(dir, "api"),
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", caller: { capture }, ...permissions }
		});
		for (const kind of KINDS) {
			await api.vault[kind];
			void api.vault[kind].data;
		}
		await api.mod;
		await api.slow;
		if (pending) {
			waiting = api.slow.wait();
			release = () => globalThis.__release2397();
		}
	}

	/**
	 * Have the host print the module inside a run, so the module's hook runs what is asked.
	 * @param {object} want - What the hook does.
	 * @returns {Promise<*>} What it got.
	 */
	async function print(want) {
		globalThis.__want2397 = want;
		globalThis.__got2397 = undefined;
		await api.slothlet.context.run({}, async () => {
			util.inspect(api.mod);
		});
		return globalThis.__got2397;
	}

	it.each(RULED)("capture %s, %s, %s: nothing refused to the module comes through", async (capture, policy, kind) => {
		await make(capture, POLICIES[policy]);
		const got = await print({ kind });
		expect(Object.keys(got), "the hook ran every way").toHaveLength(10);
		expect(through(got)).toEqual([]);
		expect(api.vault[kind].pub, "no write landed").toBe("SECRET");
	});

	it.each([false, true].flatMap((capture) => KINDS.map((kind) => [capture, kind])))(
		"capture %s, no rule, %s: the module is answered through the same calls",
		async (capture, kind) => {
			await make(capture, { policy: "allow", rules: [] });
			const got = await print({ kind });
			expect(got["read by an imported package"]).toBe("SECRET");
			expect(got["read by a handed package"]).toBe("SECRET");
			expect(got["call by an imported package"]).toBe("CALLED");
			expect(got["compare by Node"]).toBe(true);
		}
	);

	it.each([false, true].flatMap((capture) => KINDS.map((kind) => [capture, kind])))(
		"capture %s, %s: the host is answered through the same calls, outside and inside a run",
		async (capture, kind) => {
			await make(capture, POLICIES["policy deny"]);
			const expected = ["read by an imported package", "read by a handed package", "call by an imported package"];
			const answered = [...expected, "compare by Node", "compare by a package"];
			const reach = () => host.ways(api.vault[kind], kind, packages.shared, packages.lent);
			expect(through(reach())).toEqual(expect.arrayContaining(answered));
			expect(api.vault[kind].pub, "the host's write landed").toBe("CHANGED");
			api.vault[kind].pub = "SECRET";
			await api.slothlet.context.run({}, async () => {
				expect(through(reach())).toEqual(expect.arrayContaining(answered));
			});
		}
	);

	// docs/PERMISSIONS.md, "With no module call in flight": a host function a module's code calls runs as far as that module may.
	it.each([false, true].flatMap((capture) => KINDS.map((kind) => [capture, kind])))(
		"capture %s, %s: a host function the module calls reads and calls as far as the module may",
		async (capture, kind) => {
			await make(capture, POLICIES["allow with a deny"]);
			globalThis.__host2397 = (of) => host.call(api, of, packages.shared, packages.lent);
			const got = await print({ kind, host: true });
			expect(through(got)).toEqual([]);
		}
	);

	it.each([
		[false, "past the first capture", 80],
		[true, "past the first capture", 80],
		[false, "past the 1024 frames read", 1500],
		[true, "past the 1024 frames read", 1500]
	])("capture %s: a package's recursion %s is refused to a denied module", async (capture, _label, levels) => {
		await make(capture, POLICIES["allow with a deny"]);
		expect(await print({ levels })).toBe("refused");
	});

	// Under the live runtime, a host read past the frames read while a module call is waiting can't be told from that call's, outside a run.
	it.each([
		["past the first capture", 80, false],
		["past the 1024 frames read", 1500, runtime === "live" && pending]
	])("a package's recursion %s, run by the host", async (_label, levels, refused) => {
		await make(false, POLICIES["policy deny"]);
		const read = () => attempt(() => packages.shared.deep(levels, api.vault.plain));
		expect(read()).toBe(refused ? "refused" : "SECRET");
		await api.slothlet.context.run({}, async () => {
			expect(read()).toBe("SECRET");
		});
	});
});
