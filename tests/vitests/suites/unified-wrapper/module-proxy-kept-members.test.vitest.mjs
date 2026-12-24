/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/module-proxy-kept-members.test.vitest.mjs
 *	@Date: 2026-12-23T08:45:10-08:00 (1798044310)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T02:28:47-08:00 (1798108127)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a module's own Proxy answers to a node a module kept, to listings, and to code the Proxy runs (#2093).
 *
 * @description
 * Fixture `api_test_2093_proxy_kept_members`: `api/px.mjs`, `parr.mjs`, `pinst.mjs`, `pvirt.mjs` and `phold.mjs`
 * default-export module Proxies (over an object, an array, a class instance, an empty object that answers from a table of
 * its own, and an object holding a `toJSON` and an inspect hook); `api/reader.mjs` reads a path through `self`, keeps a
 * node and reads a kept one; `api/gate.mjs` hands a callback the module's `self`. Every row compares with plain
 * JavaScript: what the same operation on the same object, with no slothlet, answers, or a refusal where a rule denies
 * the reader. A run sees what was there when it started plus what is changed through it; a member added outside after
 * the run started stays out of it.
 *
 * @module tests/vitests/suites/unified-wrapper/module-proxy-kept-members
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import util from "node:util";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { HOLD, HOOK, obj, holder, virtual } from "../../../../api_tests/api_test_2093_proxy_kept_members/mk.mjs";

const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_2093_proxy_kept_members");
const EXTRA = path.join(FIXTURE, "extra");
const MODULES = ["reader", "gate", "px", "parr", "pinst", "pvirt", "phold"];

/** The configs the rows with rules run under: eager/lazy, async/live, and precise and fast attribution. */
const GATED = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["precise", "fast"].map((attribution) => ({ mode, runtime, attribution })))
);
/** The same, with the permission system off. */
const OFF = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, attribution: "off" })));

const deny = (target) => ({ caller: "**", target, effect: "deny" });
const at = (root, from) => from.split(".").reduce((node, key) => node[key], root);
const full = (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn });
const partial = (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn });
/** A full run with a tree of its own: the run mounts a folder. */
const withTree = (api, fn) =>
	full(api, async () => {
		await api.slothlet.api.add("extra", EXTRA);
		return fn();
	});

/**
 * What an ask answers, or its refusal as `throw: <code>`.
 * @param {function(): *} run - The ask.
 * @returns {Promise<*>} The answer.
 */
const attempt = async (run) => {
	try {
		return await run();
	} catch (error) {
		return `throw: ${error?.code ?? String(error?.message ?? error).slice(0, 60)}`;
	}
};

/**
 * Make an instance, load every module and have the reader keep each node.
 * @param {{mode: string, runtime: string, attribution: string}} config - The config.
 * @param {object[]} [rules] - The rules to add once the nodes are kept.
 * @returns {Promise<object>} The instance.
 */
async function make(config, rules = []) {
	const api = await slothlet({
		base: path.join(FIXTURE, "api"),
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...(config.attribution === "off" ? {} : { permissions: { policy: "allow", caller: { attribution: config.attribution } } })
	});
	for (const name of MODULES) {
		const node = api[name];
		if (config.mode === "lazy") {
			await node;
			await node?.$load?.();
		}
	}
	for (const kept of ["px", "px.box", "parr", "pinst", "pvirt", "phold"]) await api.reader.keep(kept);
	for (const rule of rules) api.slothlet.permissions.rules.add(rule);
	return api;
}

/**
 * The readers a row reads one path through: each calls the operation with the node it reads.
 * @type {Record<string, function(object, string, function(object): *): Promise<*>>}
 */
const READERS = {
	module: (api, from, op) => api.reader.run(from, op),
	moduleFull: (api, from, op) => full(api, () => api.reader.run(from, op)),
	modulePartial: (api, from, op) => partial(api, () => api.reader.run(from, op)),
	moduleNested: (api, from, op) => full(api, () => full(api, () => api.reader.run(from, op))),
	moduleNestedTwice: (api, from, op) => full(api, () => full(api, () => full(api, () => api.reader.run(from, op)))),
	moduleTree: (api, from, op) => withTree(api, () => api.reader.run(from, op)),
	viewFull: (api, from, op) => api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn: (view) => op(at(view, from)) }),
	hostFull: (api, from, op) => full(api, () => op(at(api, from))),
	hostNested: (api, from, op) => full(api, () => full(api, () => op(at(api, from)))),
	relayed: (api, from, op) => api.gate.relay(() => op(at(api, from))),
	relayedFull: (api, from, op) => full(api, () => api.gate.relay(() => op(at(api, from)))),
	keptFull: (api, from, op) => full(api, () => api.reader.kept(from, op))
};

const dscOf = (node, key) => {
	const descriptor = Object.getOwnPropertyDescriptor(node, key);
	return descriptor === undefined
		? "none"
		: JSON.stringify({ ...descriptor, value: typeof descriptor.value === "object" ? "object" : descriptor.value });
};

describe.each(GATED)("a node a module kept answers a run under the rules ($mode, $runtime, $attribution)", (config) => {
	it("a member kept before a deny is refused when it is read in a full run", async () => {
		const api = await make(config);
		api.slothlet.permissions.rules.add(deny("px.**"));
		try {
			expect(await attempt(() => full(api, () => api.reader.kept("px.box", (node) => node.s)))).toBe("throw: PERMISSION_DENIED");
			expect(await attempt(() => full(api, () => full(api, () => api.reader.kept("px.box", (node) => node.s))))).toBe(
				"throw: PERMISSION_DENIED"
			);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a descriptor of a member the module may not read, fixed on the node, hands out no value", async () => {
		const api = await make(config, [deny("px.a")]);
		Object.defineProperty(api.px, "a", { value: 5, writable: false, configurable: false, enumerable: true });
		try {
			for (const reader of ["keptFull", "moduleFull", "moduleNested", "module"]) {
				const asked = await attempt(() => READERS[reader](api, "px", (node) => Object.getOwnPropertyDescriptor(node, "a")?.value));
				expect(asked, `${reader}: the value of the descriptor`).not.toBe(5);
			}
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a member of an array Proxy the reader may not read is described to it as none, in a callback the module relays", async () => {
		const api = await make(config, [deny("parr.a")]);
		try {
			expect(await attempt(() => READERS.relayed(api, "parr", (node) => dscOf(node, "a")))).toBe("none");
			expect(await attempt(() => READERS.relayedFull(api, "parr", (node) => dscOf(node, "a")))).toBe("none");
			expect(await attempt(() => READERS.moduleFull(api, "parr", (node) => dscOf(node, "a")))).toBe("none");
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a member of a class-instance Proxy the reader may not read is not read after the node is made non-extensible, in a run with a tree of its own", async () => {
		const api = await make(config, [deny("pinst.a")]);
		try {
			const read = (node) => {
				Object.preventExtensions(node);
				return node.a;
			};
			expect(await attempt(() => READERS.moduleTree(api, "pinst", read))).toBeUndefined();
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("keys, a spread and JSON of a full run leave out a member the reader may not read", async () => {
		const api = await make(config, [deny("px.box.**")]);
		const twin = obj();
		delete twin.box;
		const list = (node) => [Object.keys(node).join(","), JSON.stringify({ ...node }), JSON.stringify(node)].join(" | ");
		try {
			const expected = list(twin);
			for (const reader of ["moduleFull", "moduleNested", "moduleTree", "keptFull"]) {
				expect(await attempt(() => READERS[reader](api, "px", list)), reader).toBe(expected);
			}
			// The view the host opens is the host's: no rule applies to it, and `_priv` is the module's private member.
			const hostTwin = obj();
			delete hostTwin._priv;
			expect(await attempt(() => READERS.viewFull(api, "px", list)), "viewFull").toBe(list(hostTwin));
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a descriptor ask and the keys of a member api.add() mounted are answered under a deny of the Proxy's members", async () => {
		const api = await make(config, [deny("px.**")]);
		try {
			await api.slothlet.api.add("px.w", EXTRA);
			const ops = (node) => [dscOf(node, "w"), Object.keys(node.w).join(",")].join(" | ");
			const outside = await attempt(() => READERS.module(api, "px", ops));
			expect(outside).not.toMatch(/^throw/);
			for (const reader of ["moduleFull", "moduleNested", "keptFull"]) {
				expect(await attempt(() => READERS[reader](api, "px", ops)), reader).toBe(outside);
			}
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a deny on the array Proxy itself leaves a run's descriptor ask and listing answering as they do outside a run", async () => {
		const api = await make(config, [deny("parr")]);
		try {
			const ops = (node) => [dscOf(node, "a"), Object.keys(node).join(",")].join(" | ");
			const outside = await attempt(() => READERS.module(api, "parr", ops));
			for (const reader of ["moduleFull", "moduleNested", "keptFull"]) {
				expect(await attempt(() => READERS[reader](api, "parr", ops)), reader).toBe(outside);
			}
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a write made through a descriptor's value, under a deny on another member's write, stays in the run", async () => {
		const api = await make(config, [deny("px.a:write")]);
		try {
			await attempt(() =>
				full(api, () =>
					api.reader.run("px", (node) => {
						Object.getOwnPropertyDescriptor(node, "box").value.s = 8;
					})
				)
			);
			expect(api.px.box.s, "the instance").toBe("SECRET");
		} finally {
			await api.slothlet.shutdown();
		}
	});
});

describe.each(GATED.concat(OFF))(
	"a run sees what was there when it started, and what is changed through it ($mode, $runtime, $attribution)",
	(config) => {
		it("a write through a node a module kept before the run is refused in a full run and the instance keeps its value", async () => {
			const api = await make(config);
			try {
				const written = await attempt(() =>
					full(api, () =>
						api.reader.kept("px", (node) => {
							node.a = 9;
							return node.a;
						})
					)
				);
				expect(written).toBe("throw: RUN_PROXY_WRITE_REFUSED");
				expect(api.px.a, "the instance").toBe(1);
			} finally {
				await api.slothlet.shutdown();
			}
		});

		for (const earlier of [false, true]) {
			it(`a member added outside after the run started stays out of it (${earlier ? "after the run read the node" : "before any read"})`, async () => {
				const api = await make(config);
				let go;
				const started = new Promise((resolve) => (go = resolve));
				try {
					const inside = (node) => [Object.keys(node).join(","), String(node.nw), String(Object.hasOwn(node, "nw"))].join(" | ");
					const run = full(api, async () => {
						if (earlier) await api.reader.run("px", (node) => typeof node.f);
						await started;
						return api.reader.run("px", inside);
					});
					api.px.nw = { s: "HOST" };
					go();
					expect(await attempt(() => run)).toBe(inside(obj()));
					expect(api.px.nw.s, "the instance").toBe("HOST");
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}

		it("a function member's descriptor hands out the function a read of the member hands out, in every reader", async () => {
			const api = await make(config);
			try {
				const same = (node) => Object.getOwnPropertyDescriptor(node, "f").value === node.f;
				for (const reader of ["module", "moduleFull", "moduleNested", "viewFull", "hostFull", "hostNested", "keptFull"]) {
					expect(await READERS[reader](api, "px", same), reader).toBe(true);
				}
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("JSON of a Proxy that answers reads from a table of its own is the plain twin's, in a run inside another", async () => {
			const api = await make(config);
			try {
				api.pvirt.nw = { s: "S" };
				const twin = virtual();
				twin.nw = { s: "S" };
				for (const reader of ["moduleFull", "moduleNested", "moduleNestedTwice", "hostNested", "viewFull"]) {
					expect(await attempt(() => READERS[reader](api, "pvirt", (node) => JSON.stringify(node))), reader).toBe(JSON.stringify(twin));
				}
			} finally {
				await api.slothlet.shutdown();
			}
		});
	}
);

describe.each(GATED.concat(OFF))(
	"code a module's Proxy runs while it is read asks the node and gets plain JavaScript's answer ($mode, $runtime, $attribution)",
	(config) => {
		const asks = (node) => [String(node.a), dscOf(node, "a"), Object.keys(node).join(","), String("a" in node)].join(" | ");

		for (const trap of ["get", "getOwnPropertyDescriptor", "ownKeys", "has"]) {
			it(`a trap hook (${trap}): the asks it makes of the node answer as they do outside it`, async () => {
				const api = await make(config);
				try {
					const outside = asks(obj());
					for (const reader of ["module", "moduleFull", "moduleNested", "keptFull", "hostFull"]) {
						const seen = [];
						HOOK.trap = trap;
						HOOK.run = () => seen.push(asks(at(api, "px")));
						try {
							await READERS[reader](api, "px", (node) => {
								void node.a;
								void dscOf(node, "a");
								void Object.keys(node);
								void ("a" in node);
							});
						} finally {
							HOOK.trap = null;
							HOOK.run = null;
						}
						expect(seen.length, `${reader}: the hook ran`).toBeGreaterThan(0);
						for (const answer of seen) expect(answer, `${reader}: asked inside the ${trap} trap`).toBe(outside);
					}
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}

		it("a toJSON the Proxy holds runs asks of the node that answer as they do outside it", async () => {
			const api = await make(config);
			try {
				const outside = asks(holder());
				for (const reader of ["module", "moduleFull", "moduleNested", "hostFull"]) {
					const seen = [];
					HOLD.toJSON = () => seen.push(asks(at(api, "phold")));
					try {
						await READERS[reader](api, "phold", (node) => JSON.stringify(node));
					} finally {
						HOLD.toJSON = null;
					}
					expect(seen.length, `${reader}: toJSON ran`).toBeGreaterThan(0);
					for (const answer of seen) expect(answer, `${reader}: asked inside toJSON`).toBe(outside);
				}
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("an inspect hook the Proxy holds runs asks of the node that answer as they do outside it", async () => {
			const api = await make(config);
			try {
				const outside = asks(holder());
				for (const reader of ["module", "moduleFull", "moduleNested", "hostFull"]) {
					const seen = [];
					HOLD.inspect = () => seen.push(asks(at(api, "phold")));
					try {
						await READERS[reader](api, "phold", (node) => util.inspect(node));
					} finally {
						HOLD.inspect = null;
					}
					expect(seen.length, `${reader}: the inspect hook ran`).toBeGreaterThan(0);
					for (const answer of seen) expect(answer, `${reader}: asked inside the inspect hook`).toBe(outside);
				}
			} finally {
				await api.slothlet.shutdown();
			}
		});
	}
);
