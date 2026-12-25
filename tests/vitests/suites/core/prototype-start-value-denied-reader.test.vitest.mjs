/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/prototype-start-value-denied-reader.test.vitest.mjs
 *	@Date: 2026-12-25T08:40:22-08:00 (1798216822)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T08:57:35-08:00 (1798217855)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that may not call the root is refused the root function's `prototype` in a run, also once the
 * instance holds another one, and what it may not read is described as outside a run (docs/PERMISSIONS.md).
 * @module tests/vitests/suites/core/prototype-start-value-denied-reader
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "prototype-start-value-denied-reader");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const OWN = { caller: "mod.**", target: "mod.**", effect: "allow" };
const DENY = { mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "**", effect: "deny" }, OWN] };
const POLICY_DENY = { mode: "on", policy: "deny", rules: [OWN] };
const HOST_CHANGES = {
	"one object": (api) => {
		api.prototype = { seed: "new" };
	},
	null: (api) => {
		api.prototype = null;
	},
	"a number": (api) => {
		api.prototype = 5;
	},
	"two objects in turn": (api) => {
		api.prototype = { seed: "new" };
		api.prototype = { seed: "newer" };
	},
	"an object, then null": (api) => {
		api.prototype = { seed: "new" };
		api.prototype = null;
	}
};

beforeAll(() => {
	for (const runtime of ["async", "live"]) {
		mkdirSync(path.join(ROOT, runtime, "mod"), { recursive: true });
		writeFileSync(path.join(ROOT, runtime, "root.mjs"), `export default function root() { return "root"; }\nexport const secret = 7;\n`);
		writeFileSync(
			path.join(ROOT, runtime, "mod", "view.mjs"),
			`import { self } from "@cldmv/slothlet/runtime/${runtime}";
const R = (f) => { try { return f(); } catch (error) { return error?.code ?? error?.name; } };
const OPS = {
	read: () => R(() => self.prototype.seed),
	method: () => R(() => self.prototype.m()),
	write: () => R(() => { self.prototype.p = 1; return "wrote"; }),
	described: () => R(() => { const { value, ...rest } = Object.getOwnPropertyDescriptor(self, "prototype"); return { ...rest, value: value === undefined ? "withheld" : R(() => value.seed) }; }),
	secret: () => R(() => Object.getOwnPropertyDescriptor(self, "secret")),
	listed: () => R(() => Object.keys(self).includes("secret")),
	define: () => ({ configurable: R(() => Reflect.defineProperty(self, "prototype", { configurable: true })), readOnly: R(() => Reflect.defineProperty(self, "prototype", { writable: false })) })
};
export const call = (op) => OPS[op]();
export const held = (op) => ({ get now() { return OPS[op](); } });
`
		);
	}
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

/**
 * One answer per reader, each on an instance of its own: a module call in the run, and a getter the module handed out.
 */
const answers = async ({ mode, runtime }, permissions, op, { change, before } = {}) => {
	const got = [];
	for (const reader of ["call", "held"]) {
		const api = await slothlet({ base: path.join(ROOT, runtime), mode, runtime, silent: true, permissions });
		try {
			const view = await api.mod.view;
			const holder = await view.held(op);
			api.prototype.seed = "start";
			api.prototype.m = () => "start";
			if (before !== undefined) await view.call(before);
			got.push(
				await api.slothlet.context.run({}, async () => {
					change?.(api);
					return reader === "call" ? view.call(op) : holder.now;
				})
			);
		} finally {
			await api.shutdown();
		}
	}
	return got;
};
const WITHHELD = { writable: true, enumerable: false, configurable: false, value: "withheld" };

describe.each(CONFIGS)("$mode $runtime", (config) => {
	describe.each(Object.keys(HOST_CHANGES))("the host puts %s at api.prototype while the run is open", (name) => {
		const change = HOST_CHANGES[name];
		it.each([
			["a deny", DENY],
			["a deny policy", POLICY_DENY]
		])("a module under %s is refused the one the run started on", async (_, permissions) => {
			for (const op of ["read", "method", "write"])
				expect(await answers(config, permissions, op, { change }), op).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED"]);
		});
		it.each([undefined, "described"])(
			"a module under a deny is described it with the value withheld (before the run: %s)",
			async (before) => {
				expect(await answers(config, DENY, "described", { change, before })).toEqual([WITHHELD, WITHHELD]);
			}
		);
		it("a module that may read it reads and is described the one the run started on", async () => {
			const allow = { mode: "on", policy: "allow" };
			expect(await answers(config, allow, "read", { change })).toEqual(["start", "start"]);
			expect(await answers(config, allow, "method", { change })).toEqual(["start", "start"]);
			expect(await answers(config, allow, "described", { change })).toEqual([
				{ ...WITHHELD, value: "start" },
				{ ...WITHHELD, value: "start" }
			]);
		});
	});
	it("a member it may not read is not described or listed in a run after the host changed another", async () => {
		const change = (api) => {
			api.other = 1;
		};
		expect(await answers(config, DENY, "secret", { change })).toEqual([undefined, undefined]);
		expect(await answers(config, DENY, "listed", { change })).toEqual([false, false]);
	});
	it("a definition the function refuses is refused for the permission first", async () => {
		const denied = { configurable: "PERMISSION_DENIED", readOnly: "PERMISSION_DENIED" };
		expect(await answers(config, DENY, "define", { before: "described" })).toEqual([denied, denied]);
	});
});
