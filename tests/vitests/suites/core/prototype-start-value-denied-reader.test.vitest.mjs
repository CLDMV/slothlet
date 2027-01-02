/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/prototype-start-value-denied-reader.test.vitest.mjs
 *	@Date: 2026-12-25T08:40:22-08:00 (1798216822)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T10:19:13-08:00 (1798222753)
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
	handed: () => R(() => { const v = Object.getOwnPropertyDescriptor(self, "prototype").value; return v === undefined ? "withheld" : v !== null && typeof v === "object" ? "object" : String(v); }),
	named: () => [R(() => self.name), R(() => Object.getOwnPropertyDescriptor(self, "name")?.value)],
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

describe.each(CONFIGS)("$mode $runtime: a rule's answer that changes between two descriptions", (config) => {
	/** A module's two descriptions and a read, the deny rule answering as `closed` says when each is made. */
	const turns = async (change, between) => {
		let closed = false;
		const rules = [{ ...DENY.rules[0], condition: () => closed }, OWN];
		const permissions = { mode: "on", policy: "allow", rules };
		const api = await slothlet({ base: path.join(ROOT, config.runtime), ...config, silent: true, permissions });
		try {
			const view = await api.mod.view;
			await view.call("listed");
			const close = () => {
				closed = true;
			};
			change(api, close);
			const first = await view.call("described");
			between?.();
			return [first.value, (await view.call("described")).value, await view.call("read")];
		} finally {
			await api.shutdown();
		}
	};
	const HANDED_THEN_REFUSED = ["start", "withheld", "PERMISSION_DENIED"];
	it("is asked again, and its new answer is obeyed", async () => {
		let shut;
		const got = await turns(
			(api, close) => {
				api.prototype.seed = "start";
				shut = close;
			},
			() => shut()
		);
		expect(got).toEqual(HANDED_THEN_REFUSED);
	});
	it("is obeyed after a Proxy trap changed it", async () => {
		const got = await turns((api, close) => {
			api.prototype = new Proxy(
				{ seed: "start" },
				{
					get(target, prop) {
						if (prop === "seed") close();
						return Reflect.get(target, prop);
					}
				}
			);
		});
		expect(got).toEqual(HANDED_THEN_REFUSED);
	});
	it("is obeyed for the answer of the getter that changed it", async () => {
		const got = await turns((api, close) => {
			api.prototype = {
				get seed() {
					close();
					return "start";
				}
			};
		});
		expect(got).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED", "PERMISSION_DENIED"]);
	});
});

describe.each(CONFIGS)("$mode $runtime: the root's name the host defines while a run is open", (config) => {
	it.each([
		["a run", (api, fn) => api.slothlet.context.run({}, fn)],
		["a nested run", (api, fn) => api.slothlet.context.run({}, () => api.slothlet.context.run({}, fn))],
		["a run through its own view", (api, fn) => api.slothlet.context.run.self({}, fn)]
	])("does not reach a denied module in %s", async (_, inside) => {
		const api = await slothlet({ base: path.join(ROOT, config.runtime), ...config, silent: true, permissions: DENY });
		try {
			const view = await api.mod.view;
			await view.call("listed");
			const got = await inside(api, async () => {
				Object.defineProperty(api, "name", { value: "sec", configurable: true });
				return view.call("named");
			});
			expect(got).toHaveLength(2);
			expect(got).not.toContain("sec");
		} finally {
			await api.shutdown();
		}
	});
});

const ALLOW = { mode: "on", policy: "allow" };
const READ_DENY = { mode: "on", policy: "allow", rules: [{ caller: "mod.**", target: "**:read", effect: "deny" }, OWN] };
const PUT = {
	"a number": () => 5,
	null: () => null,
	"an object holding code": () => ({ seed: "new", m: () => "new" }),
	"a map": () => new Map()
};
const PLACES = {
	"outside a run": (api, fn) => fn(),
	"a run": (api, fn) => api.slothlet.context.run({}, fn),
	"a nested run": (api, fn) => api.slothlet.context.run({}, () => api.slothlet.context.run({}, fn))
};

describe.each(CONFIGS)("$mode $runtime: the value a description of the root's prototype hands out", (config) => {
	/** What a module is handed by a description, the host changing `prototype` before or inside the place. */
	const handed = async (permissions, inside, value, during) => {
		const api = await slothlet({ base: path.join(ROOT, config.runtime), ...config, silent: true, permissions });
		try {
			const view = await api.mod.view;
			await view.call("listed");
			api.prototype.seed = "start";
			api.prototype.m = () => "start";
			await view.call("handed");
			if (!during) api.prototype = value();
			return await inside(api, async () => {
				if (during) api.prototype = value();
				return view.call("handed");
			});
		} finally {
			await api.shutdown();
		}
	};
	describe.each(Object.keys(PUT))("the host puts %s at api.prototype", (name) => {
		const value = PUT[name];
		// What a module reads once the host put it: an object the host assigns is held as a node, which any module passes
		// through; a number, `null` and a map are data, which the read gate withholds.
		const [allowed, denied] = {
			"a number": ["5", "withheld"],
			null: ["null", "withheld"],
			"an object holding code": ["object", "object"],
			"a map": ["object", "withheld"]
		}[name];
		it.each(Object.keys(PLACES))("before a module describes it in %s", async (place) => {
			expect(await handed(ALLOW, PLACES[place], value, false)).toBe(allowed);
			expect(await handed(DENY, PLACES[place], value, false)).toBe(denied);
			expect(await handed(READ_DENY, PLACES[place], value, false)).toBe(denied);
		});
		it.each(["a run", "a nested run"])("while %s is open, which keeps the one it started on", async (place) => {
			expect(await handed(ALLOW, PLACES[place], value, true)).toBe("object");
			expect(await handed(DENY, PLACES[place], value, true)).toBe("withheld");
			expect(await handed(READ_DENY, PLACES[place], value, true)).toBe("object");
		});
	});
});
