/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/module-proxy-ask-gates.test.vitest.mjs
 *	@Date: 2026-12-22T23:06:30-08:00 (1798009590)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T23:13:14-08:00 (1798009994)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a node fronting a module's own Proxy refuses, and whose ask gets whose answer (#2093).
 *
 * @description
 * Fixture `api_test_2093_proxy_member_reads`: `api/rpx.mjs` default-exports a recording Proxy over a plain target,
 * `api/rpx2.mjs` one whose `reenter` getter runs a callback the reader sets, `api/gate.mjs` relays a host-supplied
 * callback the module's own Proxy, and `api/store.mjs` a plain object. A descriptor ask of a member the rules deny a
 * module is left out, whatever run or view the module reads through, and the host's own ask answers the node as it
 * does with no rules; a listing a full run's module may not make is refused; a callback supplied into the module's
 * relay reads under the ceiling the relay gives it; after the host closes the node, its members are reported as the
 * node holds them, sealed or frozen, to a module reading it fresh and to one reading a view it kept; a module Proxy's
 * own trap running while a view's read is answered asks its own questions and gets its own answers, not the view's;
 * a descriptor ask in a run inside another run, and in a run with a tree of its own, runs only the descriptor trap;
 * and with the permission system off or disabled every ask answers as it does with no rules.
 *
 * @module tests/vitests/suites/unified-wrapper/module-proxy-ask-gates
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { REC } from "../../../../api_tests/api_test_2093_proxy_member_reads/rec.mjs";

const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_2093_proxy_member_reads");

/** The attributions a gated row runs under: precise and fast both name the caller. */
const GATED = ["precise", "fast"];

/** The instance configs the gated rows run under: eager/lazy, async/live, and the two attributions. */
const GATED_CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => GATED.map((attribution) => ({ mode, runtime, attribution })))
);

/** The configs the permission-less rows run under: the system off, eager/lazy and async/live. */
const UNGATED_CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The descriptor of `a`, as the node holds it while it is open. */
const OPEN_A = '{"value":1,"writable":true,"enumerable":true,"configurable":true}';
/** The descriptor of `box`, as the node holds it while it is open. */
const OPEN_BOX = '{"value":"object","writable":true,"enumerable":true,"configurable":true}';

/** The descriptor of a member, as the rows report it: `none` when the node answers none. */
const gopdOf = (node, key) => {
	const descriptor = Object.getOwnPropertyDescriptor(node, key);
	return descriptor === undefined
		? "none"
		: JSON.stringify({
				value: typeof descriptor.value === "object" && descriptor.value !== null ? "object" : descriptor.value,
				writable: descriptor.writable,
				enumerable: descriptor.enumerable,
				configurable: descriptor.configurable
			});
};
const gopdA = (node) => gopdOf(node, "a");
const gopdBox = (node) => gopdOf(node, "box");
const keysOf = (node) => Object.keys(node).join(",");
const getA = (node) => node.a;
const getBoxS = (node) => node.box.s;

/**
 * The operations the module family runs: module code reading through `self`, awaited, so the caller resolves as the
 * module, as any read the module makes after its own await does.
 * @type {Record<string, (mod: object) => Promise<*>>}
 */
const MODULE_OPS = {
	gopd: (mod) => mod.opNode("rpx", "gopd"),
	gopd_box: (mod) => mod.opNode("rpx", "gopd_box"),
	keys: (mod) => mod.opKeys("rpx"),
	get_a: (mod) => mod.opNode("rpx", "get_a"),
	get_box_s: (mod) => mod.opNode("rpx", "get_box_s")
};

/** The operations the host family runs on the node it reads. */
const HOST_OPS = {
	gopd: (api) => gopdA(api.rpx),
	gopd_box: (api) => gopdBox(api.rpx),
	keys: (api) => keysOf(api.rpx),
	get_a: (api) => getA(api.rpx),
	get_box_s: (api) => getBoxS(api.rpx)
};

/**
 * Run one operation for one reader. `module*` reads through the reader module's `self`; `viewFull` and `runSelf` read
 * through the run's own view of `self`; the `*Full`/`*Partial` readers run inside a full or partial isolation run.
 * @param {object} api - The instance.
 * @param {string} reader - Which reader runs it.
 * @param {string} op - Which operation.
 * @returns {Promise<*>} What the operation answered.
 */
/**
 * Run one ask, answering a refusal as the probes record it: `throw: <the error's code or message>`, so a refused
 * ask is one the row compares.
 * @param {function(): Promise<*>} run - The ask.
 * @returns {Promise<*>} What the ask answered, or its refusal.
 */
const attempt = async (run) => {
	try {
		return await run();
	} catch (error) {
		return `throw: ${error?.code ?? String(error?.message ?? error).slice(0, 60)}`;
	}
};

const ask = (api, reader, op) =>
	attempt(() => {
		if (reader === "module") return MODULE_OPS[op](api.reader);
		if (reader === "moduleFull")
			return api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => MODULE_OPS[op](api.reader) });
		if (reader === "modulePartial")
			return api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => MODULE_OPS[op](api.reader) });
		if (reader === "host") return HOST_OPS[op](api);
		if (reader === "hostFull") return api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => HOST_OPS[op](api) });
		if (reader === "viewFull")
			return api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn: (v) => HOST_OPS[op](v) });
		return api.slothlet.context.run.self({}, (v) => HOST_OPS[op](v));
	});

/** The readers whose asks are the module's own: the rules the module fails leave their asks out. */
const MODULE_READERS = ["module", "moduleFull", "modulePartial"];
/** The readers whose asks are the host's own: they answer the node as they do with no rules. */
const HOST_READERS = ["host", "hostFull", "viewFull", "runSelf"];

/**
 * Make an instance and load the reader module.
 * @param {{mode: string, runtime: string, attribution?: string}} config - The config the rows run under.
 * @param {object|null} permissions - The permissions option; null makes none, and an attribution makes its own.
 * @returns {Promise<object>} The instance.
 */
async function make(config, permissions = null) {
	const instance = await slothlet({
		base: path.join(FIXTURE, "api"),
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(permissions ?? (config.attribution ? { permissions: { policy: "allow", caller: { attribution: config.attribution } } } : {}))
	});
	await instance.reader;
	return instance;
}

describe.each(GATED_CONFIGS)("a module's own Proxy answers the asks the rules leave it ($mode, $runtime, $attribution)", (config) => {
	it("a descriptor ask of a member a rule denies a module is left out; the host's own ask answers the node", async () => {
		const api = await make(config);
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx.a", effect: "deny" });
		try {
			for (const reader of MODULE_READERS) {
				const value = await ask(api, reader, "gopd");
				expect(value, `${reader}: the denied member's descriptor`).toBe("none");
			}
			for (const reader of HOST_READERS) {
				const value = await ask(api, reader, "gopd");
				expect(value, `${reader}: the host's own descriptor ask`).toBe(OPEN_A);
			}
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a descriptor ask a full run's module may not make is refused; the other readers answer as the node does", async () => {
		const api = await make(config);
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx:call", effect: "deny" });
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx.**:call", effect: "deny" });
		try {
			const descriptor = await ask(api, "moduleFull", "gopd");
			expect(descriptor, "moduleFull: the refused descriptor ask").toBe("throw: PERMISSION_DENIED");
			const boxDescriptor = await ask(api, "moduleFull", "gopd_box");
			expect(boxDescriptor, "moduleFull: the refused object member's descriptor ask").toBe("throw: PERMISSION_DENIED");
			for (const reader of ["module", "modulePartial", ...HOST_READERS]) {
				const value = await ask(api, reader, "gopd");
				expect(value, `${reader}: the descriptor ask`).toBe(OPEN_A);
				const box = await ask(api, reader, "gopd_box");
				expect(box, `${reader}: the object member's descriptor ask`).toBe(OPEN_BOX);
			}
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a module opening a scoped self of its own is refused what it may not call", async () => {
		const api = await make(config);
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx:call", effect: "deny" });
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx.**:call", effect: "deny" });
		try {
			const mod = await api.reader;
			const descriptor = await attempt(() => mod.opScopedSelf("rpx", "gopd"));
			expect(descriptor, "the call-denied member's descriptor ask").toBe("throw: PERMISSION_DENIED");
			const box = await attempt(() => mod.opScopedSelf("rpx", "gopd_box"));
			expect(box, "the object member's descriptor ask").toBe("throw: PERMISSION_DENIED");
			const listed = await attempt(() => mod.opScopedSelf("rpx", "keys"));
			expect(listed, "the listing").toBe("throw: PERMISSION_DENIED");
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a node the rules deny a module is left out of its scoped self, its listing empty, its object member refused", async () => {
		const api = await make(config);
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx", effect: "deny" });
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx.**", effect: "deny" });
		try {
			const mod = await api.reader;
			const descriptor = await attempt(() => mod.opScopedSelf("rpx", "gopd"));
			expect(descriptor, "the denied node's descriptor ask").toBe("none");
			const box = await attempt(() => mod.opScopedSelf("rpx", "gopd_box"));
			expect(box, "the object member's descriptor ask").toBe("throw: PERMISSION_DENIED");
			const listed = await attempt(() => mod.opScopedSelf("rpx", "keys"));
			expect(listed, "the listing").toBe("");
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a member the rules deny a module to read is left out of its scoped self", async () => {
		const api = await make(config);
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx.a", effect: "deny" });
		try {
			const mod = await api.reader;
			const descriptor = await attempt(() => mod.opScopedSelf("rpx", "gopd"));
			expect(descriptor, "the denied member's descriptor ask").toBe("none");
			const box = await attempt(() => mod.opScopedSelf("rpx", "gopd_box"));
			expect(box, "the object member's descriptor ask").toBe(OPEN_BOX);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a listing a full run's module may not make is refused; the other readers list as the node does", async () => {
		const api = await make(config);
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx:call", effect: "deny" });
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx.**:call", effect: "deny" });
		try {
			const refused = await ask(api, "moduleFull", "keys");
			expect(refused, "moduleFull: the refused listing").toBe("throw: PERMISSION_DENIED");
			for (const reader of ["host", "module", "hostFull", "modulePartial", "viewFull", "runSelf"]) {
				const value = await ask(api, reader, "keys");
				expect(value, `${reader}: the listing`).toBe("box,a");
			}
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a node the rules deny a module leaves its descriptor out and its listing empty in a full run", async () => {
		const api = await make(config);
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx", effect: "deny" });
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx.**", effect: "deny" });
		try {
			const descriptor = await ask(api, "moduleFull", "gopd");
			expect(descriptor, "moduleFull: the denied node's descriptor").toBe("none");
			const listing = await ask(api, "moduleFull", "keys");
			expect(listing, "moduleFull: the denied node's listing").toBe("");
			for (const reader of HOST_READERS) {
				const value = await ask(api, reader, "gopd");
				expect(value, `${reader}: the host's own descriptor ask`).toBe(OPEN_A);
				const listed = await ask(api, reader, "keys");
				expect(listed, `${reader}: the listing`).toBe("box,a");
			}
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a callback supplied into the module's relay reads under the ceiling the relay gives it", async () => {
		for (const inRun of [false, true]) {
			const api = await make(config);
			api.slothlet.permissions.rules.add({ caller: "gate.**", target: "rpx", effect: "deny" });
			api.slothlet.permissions.rules.add({ caller: "gate.**", target: "rpx.**", effect: "deny" });
			await api.gate;
			try {
				const where = inRun ? " in a run" : "";
				const through = (run) =>
					inRun
						? api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.gate.relay(() => run(api.rpx)) })
						: api.gate.relay(() => run(api.rpx));
				const descriptor = await through(gopdA);
				expect(descriptor, `ceiling${where}: the denied member's descriptor`).toBe("none");
				const box = await through(gopdBox);
				expect(box, `ceiling${where}: the object member's descriptor`).toBe(OPEN_BOX);
				const listing = await through(keysOf);
				expect(listing, `ceiling${where}: the listing`).toBe("");
			} finally {
				await api.slothlet.shutdown();
			}
		}
	});

	it("a module Proxy's own trap running inside a view's read asks its own questions and gets its own answers", async () => {
		const api = await make(config);
		const mod = await api.reader;
		const inner = {
			"inner-gopd-a": () => gopdOf(api.rpx, "a"),
			"inner-gopd-box": () => gopdOf(api.rpx, "box"),
			"inner-keys": () => keysOf(api.rpx)
		};
		const expected = { "inner-gopd-a": OPEN_A, "inner-gopd-box": OPEN_BOX, "inner-keys": "box,a" };
		const withCallback = async (op, read) => {
			globalThis.rpx2Reenter = inner[op];
			try {
				return await read();
			} finally {
				delete globalThis.rpx2Reenter;
			}
		};
		const readers = {
			host: (op) => withCallback(op, () => api.rpx2.reenter),
			hostFull: (op) => withCallback(op, () => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.rpx2.reenter })),
			viewFull: (op) =>
				withCallback(op, () => api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn: (v) => v.rpx2.reenter })),
			runSelf: (op) => withCallback(op, () => api.slothlet.context.run.self({}, (v) => v.rpx2.reenter)),
			moduleFull: (op) =>
				withCallback(op, () => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => mod.opNode("rpx2", "get_reenter") })),
			modulePartial: (op) =>
				withCallback(op, () =>
					api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => mod.opNode("rpx2", "get_reenter") })
				),
			module: (op) => withCallback(op, () => mod.opNode("rpx2", "get_reenter"))
		};
		try {
			for (const op of Object.keys(inner)) {
				for (const reader of Object.keys(readers)) {
					const value = await readers[reader](op);
					expect(value, `inside the trap, ${reader}, ${op}: the ask's own answer`).toBe(expected[op]);
				}
			}
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a module Proxy's own trap asking a denied member under a view's read gets the denial its own caller earns", async () => {
		const api = await make(config);
		api.slothlet.permissions.rules.add({ caller: "**", target: "rpx.a", effect: "deny" });
		const mod = await api.reader;
		const inner = {
			"inner-gopd-a": () => gopdOf(api.rpx, "a"),
			"inner-gopd-box": () => gopdOf(api.rpx, "box"),
			"inner-keys": () => keysOf(api.rpx)
		};
		const expected = { "inner-gopd-a": "none", "inner-gopd-box": OPEN_BOX, "inner-keys": "box" };
		const withCallback = async (op, read) => {
			globalThis.rpx2Reenter = inner[op];
			try {
				return await read();
			} finally {
				delete globalThis.rpx2Reenter;
			}
		};
		const readers = {
			host: (op) => withCallback(op, () => api.rpx2.reenter),
			hostFull: (op) => withCallback(op, () => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.rpx2.reenter })),
			viewFull: (op) =>
				withCallback(op, () => api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn: (v) => v.rpx2.reenter })),
			runSelf: (op) => withCallback(op, () => api.slothlet.context.run.self({}, (v) => v.rpx2.reenter)),
			moduleFull: (op) =>
				withCallback(op, () => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => mod.opNode("rpx2", "get_reenter") })),
			modulePartial: (op) =>
				withCallback(op, () =>
					api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => mod.opNode("rpx2", "get_reenter") })
				),
			module: (op) => withCallback(op, () => mod.opNode("rpx2", "get_reenter"))
		};
		try {
			for (const op of Object.keys(inner)) {
				for (const reader of Object.keys(readers)) {
					const value = await readers[reader](op);
					expect(value, `inside the trap, ${reader}, ${op}: the ask's own answer`).toBe(expected[op]);
				}
			}
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a descriptor ask in a run inside another run runs only the descriptor trap", async () => {
		const api = await make(config);
		const mod = await api.reader;
		try {
			REC.on = false;
			REC.log.length = 0;
			const value = await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: () =>
					api.slothlet.context.scope({
						context: {},
						isolation: "full",
						fn: async () => {
							REC.phase = "op";
							REC.on = true;
							try {
								return await mod.opNode("rpx", "gopd");
							} finally {
								REC.on = false;
							}
						}
					})
			});
			const traps = REC.log.splice(0).map((asked) => `${asked.trap}:${asked.key}`);
			expect(value, "nested: what the descriptor ask answered").toBe(OPEN_A);
			expect(traps, "nested: the traps the descriptor ask ran").toStrictEqual(["getOwnPropertyDescriptor:a"]);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a descriptor ask in a run with a tree of its own runs only the descriptor trap", async () => {
		const api = await make(config);
		const mod = await api.reader;
		try {
			REC.on = false;
			REC.log.length = 0;
			const value = await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				self: true,
				fn: async (v) => {
					v.store.n = 2;
					REC.phase = "op";
					REC.on = true;
					try {
						return await mod.opNode("rpx", "gopd");
					} finally {
						REC.on = false;
					}
				}
			});
			const traps = REC.log.splice(0).map((asked) => `${asked.trap}:${asked.key}`);
			expect(value, "own tree: what the descriptor ask answered").toBe(OPEN_A);
			// The tree borrows the node, so the ask is the module's own in a run as any other: its value is read as it
			// is read outside the run, gated where the read gates it - the nested ask's plain count is the pinned one,
			// not this one (see MEDIUM 4, #2093).
			expect(traps, "own tree: the traps the descriptor ask ran").toStrictEqual(["getOwnPropertyDescriptor:a", "get:a"]);
		} finally {
			await api.slothlet.shutdown();
		}
	});
});

describe.each(UNGATED_CONFIGS)("a host-closed module Proxy answers as the node holds it ($mode, $runtime)", (config) => {
	for (const close of ["preventExtensions", "seal", "freeze"]) {
		const writable = close !== "freeze";
		const configurable = close === "preventExtensions";
		const descriptorA = `{"value":1,"writable":${writable},"enumerable":true,"configurable":${configurable}}`;
		const descriptorBox = `{"value":"object","writable":${writable},"enumerable":true,"configurable":${configurable}}`;

		it(`${close}: a module reading it fresh, one reading a view it kept, and the host in a run answer the node's members`, async () => {
			const api = await make(config, null);
			const mod = await api.reader;
			await mod.keep("rpx");
			Object[close](api.rpx);
			try {
				for (const [how, asked] of [
					["fresh", () => mod.opNode("rpx", "gopd")],
					["kept", () => mod.useKept("rpx", "gopd")]
				]) {
					const descriptor = await asked();
					expect(descriptor, `${close}, ${how}: the member's descriptor`).toBe(descriptorA);
				}
				for (const [how, asked] of [
					["fresh", () => mod.opNode("rpx", "gopd_box")],
					["kept", () => mod.useKept("rpx", "gopd_box")]
				]) {
					const descriptor = await asked();
					expect(descriptor, `${close}, ${how}: the object member's descriptor`).toBe(descriptorBox);
				}
				for (const [how, asked] of [
					["fresh", () => mod.opNode("rpx", "get_box_s")],
					["kept", () => mod.useKept("rpx", "get_box_s")]
				]) {
					const value = await asked();
					expect(value, `${close}, ${how}: the member's value`).toBe("SECRET");
				}
				const read = await mod.opNode("rpx", "get_a");
				expect(read, `${close}: the member's read`).toBe(1);
				const keptRead = await mod.useKept("rpx", "get_a");
				expect(keptRead, `${close}: the kept view's read`).toBe(1);
				const host = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => gopdA(api.rpx) });
				expect(host, `${close}: the host's descriptor ask`).toBe(descriptorA);
				const listed = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => keysOf(api.rpx) });
				expect(listed, `${close}: the host's listing`).toBe("box,a");
				const hostRead = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => getA(api.rpx) });
				expect(hostRead, `${close}: the host's read`).toBe(1);
				const hostBox = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => getBoxS(api.rpx) });
				expect(hostBox, `${close}: the host's read of the object member`).toBe("SECRET");
			} finally {
				await api.slothlet.shutdown();
			}
		});
	}
});

describe.each([{ mode: "off" }, { mode: "disabled" }])("with the permission system $mode, every ask answers as with none", (mode) => {
	it("a read, a descriptor ask and a listing answer the node, for the host and for a module in a full run", async () => {
		const instance = await slothlet({
			base: path.join(FIXTURE, "api"),
			mode: "eager",
			runtime: "async",
			silent: true,
			...(mode.mode === "off" ? {} : { permissions: { mode: mode.mode } })
		});
		await instance.reader;
		try {
			for (const reader of ["host", "moduleFull"]) {
				const descriptor = await ask(instance, reader, "gopd");
				expect(descriptor, `${reader}: the descriptor ask`).toBe(OPEN_A);
				const listing = await ask(instance, reader, "keys");
				expect(listing, `${reader}: the listing`).toBe("box,a");
				const value = await ask(instance, reader, "get_a");
				expect(value, `${reader}: the read`).toBe(1);
			}
		} finally {
			await instance.slothlet.shutdown();
		}
	});
});

describe("a plain frozen export read through a view the module kept", () => {
	it("answers its members as the object holds them, across a descriptor ask", async () => {
		const api = await make({ mode: "eager", runtime: "async", attribution: "precise" });
		const mod = await api.reader;
		await mod.keep("store");
		Object.freeze(api.store);
		try {
			const value = await mod.useKept("store", "get_a");
			expect(value, "the member's read").toBe(1);
			const again = await mod.useKept("store", "get_a");
			expect(again === value, "two reads of the frozen member answer one object").toBe(true);
			const descriptor = await mod.useKept("store", "gopd");
			expect(descriptor, "the member's descriptor").toBe('{"value":1,"writable":false,"enumerable":true,"configurable":false}');
		} finally {
			await api.slothlet.shutdown();
		}
	});
});
