/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-unloaded-writes.test.vitest.mjs
 *	@Date: 2026-11-03T08:06:32-08:00 (1793721992)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T07:49:35-08:00 (1796917775)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write through a lazy node that has not loaded yet lands once it loads, as in eager mode (#653).
 *
 * @description
 * Fixture `api_test_lazy_unloaded_write`:
 * ```
 * base/root.mjs              noop()
 * holder/owner.mjs           writeOwnInner()            — the module writing its own unloaded node through self
 * holder/deep/inner/leaf.mjs leaf()                     — loaded only when reached
 * holder/deep/cfg.mjs        frozen, getterOnly, guarded, plain
 * writer/ops.mjs             assign(), touch()          — another module, mounted as `writer` and as `intruder`
 * broken/deep/bad.mjs        fails to load while the test asks it to
 * race/a/x.mjs               getterOnly                 — its load waits on a gate the test opens
 * race/a/sub/z.mjs           getterOnly                 — one folder below `a`
 * race/b/y.mjs               y()                        — a sibling reloaded on its own
 * co/c1/k/v.mjs              getterOnly                 — mounted at `co` with c2, which lacks `k`
 * co/c2/other.mjs            other()                    — reloaded on its own
 * relay/a/w.mjs              obj                        — its `s` setter writes through a node the test hands over
 * relay/a/deep/t.mjs         getterOnly                 — one folder below `a`
 * relay/b/y.mjs              y()                        — a sibling reloaded on its own
 * ```
 * Reading a member of a node a lazy instance has not loaded hands back a stand-in for it until it loads. An
 * assignment, a definition, a deletion, or a new prototype made through the stand-in is judged at once, as the same
 * change on a loaded node is, and made on the node when it loads, as the module that made it. One the loaded node
 * refuses fails the next await or call through that node with `LAZY_WRITE_REFUSED`, and is named in a
 * `WARNING_LAZY_WRITE_REFUSED` warning when it is refused. Freezing, sealing, or closing the stand-in to extension
 * closes it at once and closes the node the same way when it loads, after the changes made before. A definition of a
 * name the node's own load provides replaces the member with the flags it was made with, and one that leaves fields
 * out is completed at the load from the member the load provides, as each is on a loaded node (#1256); nothing is
 * made for it where it was made, so what the load carries leaves behind what a define on the loaded node leaves, a
 * reload keeps or drops it as it keeps or drops one of those, one made while the node's load is already running is
 * recorded all the same — the read that reached it asked for the load — and one that fixes the member against change
 * (`configurable: false`) is left as it was.
 *
 * @module tests/vitests/suites/lazy/lazy-unloaded-writes
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothletInstance from "@cldmv/slothlet";
import { refusedChangeCount, resolveWrapper } from "#handlers/unified-wrapper";
import { TEST_DIRS, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

/**
 * Create an instance with `permissions.provenance` pinned off (#597, #682): under vitest this file's code is
 * transformed, so it cannot be verified as the host's own source.
 * @param {object} config - The instance's configuration.
 * @returns {Promise<object>} The api.
 */
const slothlet = (config) =>
	slothletInstance(config?.permissions ? { ...config, permissions: { caller: { provenance: false }, ...config.permissions } } : config);

const FIXTURE = TEST_DIRS.API_TEST_LAZY_UNLOADED_WRITE;
const BREAK = Symbol.for("slothlet.test.i653.break");

/**
 * Run a change and report its outcome.
 * @param {function(): *} change - The change.
 * @returns {string} `"done"`, or the code (or error name) it was refused with.
 */
function outcome(change) {
	try {
		change();
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Report what awaiting a value gives: `"ok"` or the code it rejected with.
 * @param {*} value - What to await.
 * @returns {Promise<string>} The outcome.
 */
async function settled(value) {
	try {
		await value;
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

describe.each([{ runtime: "async" }, { runtime: "live" }])("writes through an unloaded lazy node (#653) — $runtime", ({ runtime }) => {
	let api;

	afterEach(async () => {
		delete globalThis[BREAK];
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the base module and mount the holder and the two writer modules.
	 * @param {"eager"|"lazy"} mode - The instance's mode.
	 * @param {object} [options] - More configuration.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(mode, options = {}) {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, diagnostics: true, ...options });
		await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
		await api.slothlet.api.add("writer", path.join(FIXTURE, "writer"), { id: "writer" });
		await api.slothlet.api.add("intruder", path.join(FIXTURE, "writer"), { id: "intruder" });
		return api;
	}

	/**
	 * Make every change eager mode accepts, before anything below `holder` has loaded, then load and report.
	 * @param {"eager"|"lazy"} mode - The instance's mode.
	 * @returns {Promise<object>} What landed.
	 */
	async function acceptedShapes(mode) {
		await load(mode);
		const proto = { marker: "proto" };
		const made = {
			planted: outcome(() => {
				api.holder.deep.inner.planted = 1;
			}),
			twice: outcome(() => {
				api.holder.deep.inner.twice = 1;
				api.holder.deep.inner.twice = 2;
				api.holder.deep.inner.twice = 3;
			}),
			writeThenDelete: outcome(() => {
				api.holder.deep.inner.gone = 1;
				delete api.holder.deep.inner.gone;
			}),
			overLeaf: outcome(() => {
				api.holder.deep.inner.leaf = 5;
			}),
			removePlain: outcome(() => {
				delete api.holder.deep.cfg.plain.p;
			}),
			define: outcome(() => Object.defineProperty(api.holder.deep.inner, "defined", { value: 6, configurable: true, writable: true })),
			defineFixed: outcome(() => Object.defineProperty(api.holder.deep.inner, "fixed", { value: 7, enumerable: true })),
			setPrototype: outcome(() => Object.setPrototypeOf(api.holder.deep.cfg.plain, proto)),
			byOwner: await api.holder.owner.writeOwnInner("byOwner", 8),
			byWriter: await api.writer.ops.assign("byWriter", 9)
		};
		const inner = await api.holder.deep.inner;
		const plain = await api.holder.deep.cfg.plain;
		const result = {
			made,
			planted: inner.planted,
			twice: inner.twice,
			gone: "gone" in inner,
			leaf: inner.leaf,
			plainP: plain.p,
			defined: inner.defined,
			fixed: Object.getOwnPropertyDescriptor(inner, "fixed")?.configurable,
			fixedValue: inner.fixed,
			// What a new prototype on a node shows is eager mode's to decide; lazy mode only has to show the same.
			prototype: Object.getPrototypeOf(plain) === proto,
			byOwner: inner.byOwner,
			byWriter: inner.byWriter
		};
		await api.slothlet.shutdown();
		api = null;
		return result;
	}

	it("lands every change eager mode accepts once the node loads, as eager mode does", async () => {
		const eager = await acceptedShapes("eager");
		const lazy = await acceptedShapes("lazy");
		expect(lazy).toEqual(eager);
		expect(lazy).toMatchObject({
			planted: 1,
			twice: 3,
			gone: false,
			leaf: 5,
			plainP: undefined,
			defined: 6,
			fixed: false,
			fixedValue: 7,
			byOwner: 8,
			byWriter: 9
		});
	});

	it("keeps a frozen export frozen: eager mode throws at the write, lazy mode refuses it when the node loads", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const made = outcome(() => {
				api.holder.deep.cfg.frozen.a = 2;
			});
			const awaited = await settled(api.holder.deep.cfg.frozen);
			const node = await api.holder.deep.cfg.frozen;
			reports[mode] = { made, awaited, a: node.a, frozen: Object.isFrozen(node) };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.eager).toEqual({ made: "TypeError", awaited: "ok", a: 1, frozen: true });
		expect(reports.lazy).toEqual({ made: "done", awaited: "LAZY_WRITE_REFUSED", a: 1, frozen: true });
	});

	it("lands a queued write before any await of the node resolves, however many are waiting", async () => {
		await load("lazy");
		api.holder.deep.inner.planted = 1;
		const [first, second, called] = await Promise.all([api.holder.deep.inner, api.holder.deep.inner, api.holder.deep.inner.leaf()]);
		expect(first.planted).toBe(1);
		expect(second.planted).toBe(1);
		expect(called).toBe("leaf");
	});

	it("makes a write through a stand-in whose node has loaded at once, refusals included", async () => {
		await load("lazy");
		const inner = api.holder.deep.inner;
		await inner;
		inner.late = 4;
		expect(api.holder.deep.inner.late).toBe(4);
		const getterOnly = api.holder.deep.cfg.getterOnly;
		await getterOnly;
		expect(() => {
			getterOnly.g = 2;
		}).toThrow(TypeError);
	});

	it("defines, deletes, and sets the prototype through a stand-in whose node has loaded at once, as eager mode does", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const plain = api.holder.deep.cfg.plain;
			const inner = api.holder.deep.inner;
			await plain;
			await inner;
			reports[mode] = {
				define: outcome(() => Object.defineProperty(inner, "defined", { value: 1, configurable: true })),
				fixed: outcome(() => Object.defineProperty(inner, "fixed", { value: 2 })),
				removeFixed: outcome(() => {
					delete inner.fixed;
				}),
				remove: outcome(() => {
					delete plain.p;
				}),
				prototype: outcome(() => Object.setPrototypeOf(plain, null)),
				landed: [api.holder.deep.inner.defined, api.holder.deep.inner.fixed, api.holder.deep.cfg.plain.p]
			};
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.lazy.landed).toEqual([1, 2, undefined]);
	});

	it("keeps a member defined fixed through an unloaded node, as eager mode does", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inner = api.holder.deep.inner;
			reports[mode] = {
				fixed: outcome(() => Object.defineProperty(inner, "fixed", { value: 2, configurable: false })),
				removeFixed: outcome(() => {
					delete inner.fixed;
				}),
				assignFixed: outcome(() => {
					inner.fixed = 3;
				}),
				redefineFixed: outcome(() => Object.defineProperty(inner, "fixed", { value: 4 }))
			};
			reports[mode].landed = (await api.holder.deep.inner).fixed;
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.lazy).toEqual({
			fixed: "done",
			removeFixed: "TypeError",
			assignFixed: "TypeError",
			redefineFixed: "TypeError",
			landed: 2
		});
	});

	/**
	 * How a node reads once closed: `"frozen"`, `"sealed"`, `"closed"`, or `"open"`.
	 * @param {object} node - The node.
	 * @returns {string} Its state.
	 */
	const lockState = (node) =>
		Object.isFrozen(node) ? "frozen" : Object.isSealed(node) ? "sealed" : Object.isExtensible(node) ? "open" : "closed";

	it.each([
		["freeze", "frozen"],
		["seal", "sealed"],
		["preventExtensions", "closed"]
	])("closes the node with %s once it loads, as eager mode does", async (kind, expected) => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const standIn = api.holder.deep.inner;
			reports[mode] = { made: outcome(() => Object[kind](standIn)), standIn: lockState(standIn) };
			reports[mode].node = lockState(await api.holder.deep.inner);
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.lazy).toEqual({ made: "done", standIn: expected, node: expected });
	});

	it("lands a write made before the node was closed, and refuses one after, as eager mode does", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inner = api.holder.deep.inner;
			const plain = api.holder.deep.cfg.plain;
			const frozenExport = api.holder.deep.cfg.frozen;
			reports[mode] = {
				before: outcome(() => {
					inner.before = 1;
				}),
				freeze: outcome(() => Object.freeze(inner)),
				after: outcome(() => {
					inner.after = 2;
				}),
				define: outcome(() => Object.defineProperty(inner, "defined", { value: 3 })),
				prototype: outcome(() => Object.setPrototypeOf(inner, {})),
				closePlain: outcome(() => Object.preventExtensions(plain)),
				sealFrozenExport: outcome(() => Object.seal(frozenExport))
			};
			const node = await api.holder.deep.inner;
			reports[mode].landed = [node.before, node.after, node.defined, lockState(node)];
			reports[mode].others = [lockState(await api.holder.deep.cfg.plain), lockState(await api.holder.deep.cfg.frozen)];
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.lazy).toMatchObject({
			before: "done",
			freeze: "done",
			after: "TypeError",
			define: "TypeError",
			prototype: "TypeError",
			landed: [1, undefined, undefined, "frozen"],
			others: ["closed", "frozen"]
		});
	});

	it("closes the node to the strongest state any stand-in for it reached", async () => {
		await load("lazy");
		Object.preventExtensions(api.holder.deep.inner);
		expect(await api.writer.ops.close("seal")).toBe("done");
		expect(await api.holder.owner.closeOwnInner("freeze")).toBe("done");
		expect(lockState(await api.holder.deep.inner)).toBe("frozen");
	});

	it("refuses a new member through a stand-in closed to extension once the node loads, and warns", async () => {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, diagnostics: true });
		await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
		const inner = api.holder.deep.inner;
		Object.preventExtensions(inner);
		inner.leaf = 5;
		inner.added = 1;
		expect(await settled(api.holder.deep.inner)).toBe("LAZY_WRITE_REFUSED");
		const node = api.holder.deep.inner;
		expect([node.leaf, node.added, Object.isExtensible(node)]).toEqual([5, undefined, false]);
		const warnings = api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED");
		expect(warnings.map((warning) => warning.details.path)).toEqual([["holder", "deep", "inner"]]);
		expect(warnings[0].cause).toBeInstanceOf(TypeError);
	});

	it("warns of a refused change that nothing awaits", async () => {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, diagnostics: true });
		await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
		api.holder.deep.cfg.getterOnly.g = 2;
		// Loaded through another member, not through a stand-in the refused change was made on.
		await api.holder.deep.cfg.plain;
		const warnings = api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED");
		expect(warnings.map((warning) => [warning.details.path, warning.details.operation])).toEqual([
			[["holder", "deep", "cfg", "getterOnly"], "set"]
		]);
	});

	it("still records the warning when the instance is silent (#838)", async () => {
		await load("lazy");
		api.holder.deep.cfg.getterOnly.g = 2;
		expect(await settled(api.holder.deep.cfg.getterOnly)).toBe("LAZY_WRITE_REFUSED");
		expect(api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED")).toHaveLength(1);
	});

	it.each(["freeze", "seal"])("closes an object node with %s once it loads, refusing nothing, as eager mode does", async (kind) => {
		const refusals = []; // per instance (#819): gathered from each instance before it shuts down
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, diagnostics: true });
			await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
			const made = outcome(() => Object[kind](api.holder.deep.cfg.plain));
			const awaited = await settled(api.holder.deep.cfg.plain);
			reports[mode] = [made, awaited, lockState(api.holder.deep.cfg.plain), api.holder.deep.cfg.plain.p];
			refusals.push(...api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED"));
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.lazy).toEqual(["done", "ok", kind === "freeze" ? "frozen" : "sealed", 1]);
		expect(refusals).toEqual([]);
	});

	it("refuses a callable `then` defined through an unloaded node at once, as eager mode does", async () => {
		const codes = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			codes[mode] = [
				outcome(() => Object.defineProperty(api.holder.deep.inner, "then", { value: () => {}, configurable: true })),
				outcome(() => Object.defineProperty(api.holder.deep.inner, "then", { get: () => () => {}, configurable: true }))
			];
			await api.slothlet.shutdown();
			api = null;
		}
		expect(codes.lazy).toEqual(codes.eager);
		expect(codes.lazy).toEqual(["API_MEMBER_THEN_RESERVED", "API_MEMBER_THEN_RESERVED"]);
	});

	it("runs a queued assignment's setter in the context it was made in, not the one that loads the node", async () => {
		const tenants = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			await api.slothlet.context.run({ tenant: "A" }, () => {
				api.holder.deep.ctx.probe.s = 1;
			});
			await api.slothlet.context.run({ tenant: "B" }, async () => {
				await api.holder.deep.ctx.probe;
			});
			tenants[mode] = await api.holder.deep.ctx.tenants();
			await api.slothlet.shutdown();
			api = null;
		}
		expect(tenants.lazy).toEqual(tenants.eager);
		expect(tenants.lazy).toEqual(["A"]);
	});

	it("answers `in` and the descriptor for a member its reader assigned through it, until deleted", async () => {
		await load("lazy");
		const inner = api.holder.deep.inner;
		inner.planted = 1;
		Object.defineProperty(inner, "defined", { get: () => 2, enumerable: true, configurable: true });
		expect(await api.writer.ops.assign("byWriter", 3)).toBe("done");
		expect(["planted" in inner, "defined" in inner, "never" in inner]).toEqual([true, true, false]);
		expect(Object.getOwnPropertyDescriptor(inner, "planted")).toEqual({ value: 1, writable: true, enumerable: true, configurable: true });
		expect(typeof Object.getOwnPropertyDescriptor(inner, "defined").get).toBe("function");
		// Another module's queued value is read through the node's gates once it loads, not through the host's stand-in.
		expect("byWriter" in inner).toBe(false);
		delete inner.planted;
		expect("planted" in inner).toBe(false);
		expect(Object.getOwnPropertyDescriptor(inner, "planted")).toBeUndefined();
		const node = await api.holder.deep.inner;
		expect(["planted" in node, node.defined, node.byWriter]).toEqual([false, 2, 3]);
	});

	it("reads a member defined fixed through an unloaded node, new or existing, as eager mode does", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const inner = api.holder.deep.inner;
			Object.defineProperty(inner, "fixedNew", { value: 1, configurable: false, writable: false });
			Object.defineProperty(inner, "leaf", { value: () => "fixed", configurable: false, writable: false });
			reports[mode] = [
				inner.fixedNew,
				api.holder.deep.inner.fixedNew,
				inner.leaf(),
				Object.getOwnPropertyDescriptor(inner, "fixedNew").value
			];
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.lazy).toEqual([1, 1, "fixed", 1]);
	});

	it("shows a module the members it queued from any of its functions, and the host only its own", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			expect(await api.writer.ops.assign("byWriter", 1)).toBe("done");
			api.holder.deep.inner.byHost = 2;
			reports[mode] = [await api.writer.ops.peek("byWriter"), await api.writer.ops.peek("byHost"), "byHost" in api.holder.deep.inner];
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy[0]).toBe(reports.eager[0]);
		expect(reports.lazy[2]).toBe(reports.eager[2]);
		expect(reports.lazy).toEqual([true, false, true]);
	});

	it("treats writes queued before a module reload as writes made on the loaded node", async () => {
		const grant = { permissions: { rules: [{ caller: "writer.**", target: "holder.**:write", effect: "allow" }] } };
		const reports = {};
		for (const variant of ["loaded", "queued"]) {
			await load("lazy", grant);
			if (variant === "loaded") await api.holder.deep.inner;
			api.holder.deep.inner.planted = 1;
			expect(await api.writer.ops.assign("byWriter", 2)).toBe("done");
			await api.slothlet.api.reload("holder");
			const inner = await api.holder.deep.inner;
			reports[variant] = [inner.planted, inner.byWriter];
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.queued).toEqual(reports.loaded);
	});

	it("makes a write queued before a module reload before the reload, so a refused one is still reported", async () => {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, diagnostics: true });
		await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
		api.holder.deep.cfg.getterOnly.g = 2;
		await api.slothlet.api.reload("holder");
		const warnings = api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED");
		expect(warnings.map((warning) => warning.details.path)).toEqual([["holder", "deep", "cfg", "getterOnly"]]);
	});

	it("handles a whole-instance reload as eager mode does, with nothing left to replay or refuse", async () => {
		const refusals = []; // per instance (#819): gathered from each instance before it shuts down
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, diagnostics: true });
			await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
			api.holder.deep.inner.planted = 1;
			await api.slothlet.reload();
			const awaited = await settled(api.holder.deep.inner);
			reports[mode] = [awaited, api.holder.deep.inner.planted];
			refusals.push(...api.slothlet.warnings.get().filter((warning) => warning.code === "WARNING_LAZY_WRITE_REFUSED"));
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.lazy[0]).toBe("ok");
		expect(refusals).toEqual([]);
	});

	it("leaves a loaded node as it is when a change made on it was refused, as eager mode does", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const made = outcome(() => {
				api.holder.deep.cfg.getterOnly.g = 2;
			});
			// Loaded through a sibling, so no stand-in for the node is awaited.
			await api.holder.deep.cfg.plain;
			const returned = api.holder.owner.syncNode();
			reports[mode] = {
				made,
				sync: !(returned instanceof Promise),
				then: typeof api.holder.deep.cfg.getterOnly.then,
				g: returned instanceof Promise ? "promise" : returned.g
			};
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual({ ...reports.eager, made: "done" });
		expect(reports.lazy).toEqual({ made: "done", sync: true, then: "undefined", g: 1 });
	});

	it("hands back a promise from a stand-in's `then` called with one callback", async () => {
		await load("lazy");
		api.holder.deep.cfg.getterOnly.g = 2;
		let returned;
		expect(
			outcome(() => {
				returned = api.holder.deep.cfg.getterOnly.then((value) => value);
			})
		).toBe("done");
		expect(returned).toBeInstanceOf(Promise);
		expect(await settled(returned)).toBe("LAZY_WRITE_REFUSED");
		expect(await api.holder.deep.inner.then((inner) => typeof inner.leaf)).toBe("function");
	});

	it("loads, on a module reload, only the nodes holding changes made under that module", async () => {
		const gate = Symbol.for("slothlet.test.i653.gate");
		let open;
		globalThis[gate] = new Promise((resolve) => {
			open = resolve;
		});
		try {
			await load("lazy");
			await api.slothlet.api.add("slow", path.join(FIXTURE, "slow"), { id: "slow" });
			// The node holding this change cannot load until the gate opens.
			api.slow.hold.wait.x = 1;
			const reloaded = api.slothlet.api.reload("writer").then(() => "reloaded");
			const timer = new Promise((resolve) => setTimeout(() => resolve("waiting"), 2000));
			expect(await Promise.race([reloaded, timer])).toBe("reloaded");
		} finally {
			open();
			delete globalThis[gate];
		}
		expect((await api.slow.hold.wait).x).toBe(1);
	});

	describe("refusals of queued changes", () => {
		/**
		 * Queue a change the loaded node refuses, then load the node through another member so nothing takes the refusal.
		 * @returns {Promise<void>}
		 */
		async function leaveRefusal() {
			api.holder.deep.cfg.getterOnly.g = 2;
			await api.holder.deep.cfg.plain;
		}

		it("are dropped when the node is reloaded", async () => {
			await load("lazy");
			const instance = resolveWrapper(api.holder).____slothlet;
			for (let round = 0; round < 3; round++) {
				await leaveRefusal();
				expect(refusedChangeCount(instance)).toBe(1);
				await api.slothlet.api.reload("holder");
				expect(refusedChangeCount(instance)).toBe(0);
			}
			expect(await settled(api.holder.deep.cfg.getterOnly)).toBe("ok");
		});

		it.each([["race.b"], ["race.a"], ["race"]])(
			"are dropped when the module is reloaded while the load making them runs (reload %s)",
			async (reloadPath) => {
				const gate = Symbol.for("slothlet.test.i653.raceGate");
				let open;
				globalThis[gate] = new Promise((resolve) => {
					open = resolve;
				});
				try {
					await load("lazy");
					await api.slothlet.api.add("race", path.join(FIXTURE, "race"), { id: "race" });
					await api.race;
					// The read starts `a`'s load, which waits on the gate; the change is refused when it finishes.
					api.race.a.x.getterOnly.g = 2;
					const reloaded = api.slothlet.api.reload(reloadPath);
					open();
					await reloaded;
				} finally {
					open();
					delete globalThis[gate];
				}
				expect(await settled(api.race.a.x.getterOnly)).toBe("ok");
			}
		);

		it.each([["race.b"], ["race.a"], ["race"], [null]])(
			"are dropped for a node further down a node reloaded away while it loaded (reload %s)",
			async (reloadPath) => {
				const gate = Symbol.for("slothlet.test.i653.raceGate");
				let open;
				globalThis[gate] = new Promise((resolve) => {
					open = resolve;
				});
				try {
					await load("lazy");
					await api.slothlet.api.add("race", path.join(FIXTURE, "race"), { id: "race" });
					await api.race;
					const loading = api.race.a;
					// Queued on `a`, whose load waits on the gate; once `a` has loaded, the change moves down to `a.sub`.
					api.race.a.sub.z.getterOnly.g = 2;
					const reloaded = reloadPath ? api.slothlet.api.reload(reloadPath) : Promise.resolve();
					open();
					await reloaded;
					// Let the load the reload did not wait for, and the load of `a.sub` the change moved down to, finish
					// before reading the rebuilt node.
					await settled(loading);
					await settled(loading.sub);
				} finally {
					open();
					delete globalThis[gate];
				}
				expect(await settled(api.race.a.sub.z.getterOnly)).toBe("ok");
			}
		);

		it.each([
			["c2", "LAZY_WRITE_REFUSED"],
			[null, "LAZY_WRITE_REFUSED"],
			["c1", "ok"]
		])("of one module mounted with another are kept when the other reloads (reload %s)", async (reloadID, expected) => {
			await load("lazy");
			await api.slothlet.api.add("co", path.join(FIXTURE, "co", "c1"), { id: "c1" });
			await api.slothlet.api.add("co", path.join(FIXTURE, "co", "c2"), { id: "c2", collision: { mode: "merge" } });
			// Only c1 provides `k.v`.
			const standIn = api.co.k.v.getterOnly;
			standIn.g = 2;
			if (reloadID) await api.slothlet.api.reload(reloadID);
			expect(await settled(standIn)).toBe(expected);
		});

		describe("of a change a setter makes while a queued change replays", () => {
			const RELAY = Symbol.for("slothlet.test.i653.relay");
			const GATE = Symbol.for("slothlet.test.i653.relayGate");
			let other;

			afterEach(async () => {
				delete globalThis[RELAY];
				delete globalThis[GATE];
				if (other?.slothlet?.shutdown) await other.slothlet.shutdown();
				other = null;
			});

			it.each([["relay.b"], [null]])(
				"stand with the node the setter wrote through, not the node replaying (reload %s)",
				async (reloadPath) => {
					let open;
					globalThis[GATE] = new Promise((resolve) => {
						open = resolve;
					});
					await load("lazy");
					await api.slothlet.api.add("relay", path.join(FIXTURE, "relay"), { id: "relay" });
					await api.relay;
					// Queued on `a`, whose load waits on the gate. Replayed once it loads, the setter writes through the
					// api as it is by then: below a node `a` that loaded, through a stand-in for `a.deep`.
					api.relay.a.w.obj.s = 1;
					let held;
					globalThis[RELAY] = () => (held = api.relay.a.deep.t.getterOnly);
					if (reloadPath) await api.slothlet.api.reload(reloadPath);
					delete globalThis[GATE];
					open();
					await api.relay.a;
					await new Promise((resolve) => setTimeout(resolve, 50));
					delete globalThis[RELAY];
					expect(await settled(held)).toBe("LAZY_WRITE_REFUSED");
				}
			);

			it.each([["relay"], [null]])("stand with the other instance's node it was written through (reload %s)", async (reloadPath) => {
				await load("lazy");
				await api.slothlet.api.add("relay", path.join(FIXTURE, "relay"), { id: "relay" });
				other = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true });
				await other.slothlet.api.add("relay", path.join(FIXTURE, "relay"), { id: "relay" });
				await other.relay.a;
				// Replayed when this instance's `a` loads, the setter writes through a stand-in for the other's `a.deep`.
				let held;
				globalThis[RELAY] = () => (held = other.relay.a.deep.t.getterOnly);
				await api.relay;
				api.relay.a.w.obj.s = 1;
				await api.relay.a;
				delete globalThis[RELAY];
				if (reloadPath) await api.slothlet.api.reload(reloadPath);
				expect(await settled(held)).toBe("LAZY_WRITE_REFUSED");
			});
		});

		it("are dropped when the module is removed and added again", async () => {
			await load("lazy");
			const instance = resolveWrapper(api.holder).____slothlet;
			await leaveRefusal();
			await api.slothlet.api.remove("holder");
			await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
			expect(refusedChangeCount(instance)).toBe(0);
			expect(await settled(api.holder.deep.cfg.getterOnly)).toBe("ok");
		});

		it("are dropped when the whole instance reloads", async () => {
			await load("lazy");
			const instance = resolveWrapper(api.holder).____slothlet;
			for (let round = 0; round < 3; round++) {
				await leaveRefusal();
				await api.slothlet.reload();
				expect(refusedChangeCount(instance)).toBe(0);
			}
			expect(await settled(api.holder.deep.cfg.getterOnly)).toBe("ok");
		});

		it("are dropped when the instance shuts down", async () => {
			await load("lazy");
			const instance = resolveWrapper(api.holder).____slothlet;
			await leaveRefusal();
			expect(refusedChangeCount(instance)).toBe(1);
			await api.slothlet.shutdown();
			api = null;
			expect(refusedChangeCount(instance)).toBe(0);
		});
	});

	it("refuses a callable `then` at once, as eager mode does", async () => {
		const codes = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			codes[mode] = outcome(() => {
				api.holder.deep.inner.then = () => {};
			});
			await api.slothlet.shutdown();
			api = null;
		}
		expect(codes).toEqual({ eager: "API_MEMBER_THEN_RESERVED", lazy: "API_MEMBER_THEN_RESERVED" });
	});

	it("fails the next await or call through a node that refused a queued write, then answers as usual", async () => {
		await load("lazy");
		api.holder.deep.cfg.getterOnly.g = 2;
		api.holder.deep.cfg.guarded.g = 2;
		api.holder.deep.nope.x = 1;
		// Each read below is made before anything has loaded, through a stand-in that waits for it.
		const refused = [];
		const reads = [api.holder.deep.cfg.getterOnly, api.holder.deep.cfg.guarded.run(), api.holder.deep.nope, api.holder.deep.cfg.plain];
		const outcomes = await Promise.all(
			reads.map(async (read) => {
				try {
					await read;
					return "ok";
				} catch (error) {
					refused.push(error);
					return error?.code ?? String(error);
				}
			})
		);
		expect(outcomes).toEqual(["LAZY_WRITE_REFUSED", "LAZY_WRITE_REFUSED", "LAZY_WRITE_REFUSED", "ok"]);
		for (const error of refused) expect(error.cause).toBeInstanceOf(TypeError);
		expect(api.holder.deep.cfg.getterOnly.g).toBe(1);
		expect(api.holder.deep.cfg.guarded.run()).toBe("ran");
		expect(api.holder.deep.nope).toBeUndefined();
	});

	it("fails only the first await through a node that refused a queued write", async () => {
		await load("lazy");
		api.holder.deep.cfg.getterOnly.g = 2;
		const first = api.holder.deep.cfg.getterOnly;
		const second = api.holder.deep.cfg.getterOnly;
		expect([await settled(first), await settled(second)]).toEqual(["LAZY_WRITE_REFUSED", "ok"]);
	});

	it("re-queues a write on a deeper node that has not loaded either", async () => {
		await load("lazy");
		api.holder.deep.inner.planted = 1;
		// Loading `deep` alone leaves `inner` unloaded; the write waits for it.
		await api.holder.deep.cfg;
		expect((await api.holder.deep.inner).planted).toBe(1);
	});

	it.each([
		["the node the stand-in waits for", (broken) => broken.deep.bad, (broken) => (broken.deep.bad.x = 1)],
		["a node further down", (broken) => broken.outer.inner, (broken) => (broken.outer.inner.x = 1)]
	])("discards the queued writes of %s when it fails to load, which fails as it does with none", async (_label, read, write) => {
		const codes = [];
		for (const written of [false, true]) {
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode: "lazy", runtime, silent: true });
			await api.slothlet.api.add("broken", path.join(FIXTURE, "broken"), { id: "broken" });
			globalThis[BREAK] = true;
			if (written) write(api.broken);
			codes.push(await withSuppressedSlothletErrorOutput(() => settled(read(api.broken))));
			delete globalThis[BREAK];
			await api.slothlet.shutdown();
			api = null;
		}
		expect(codes[1]).toBe(codes[0]);
		expect(codes[0]).not.toBe("ok");
	});

	describe("permissions", () => {
		const grant = { permissions: { rules: [{ caller: "writer.**", target: "holder.**:write", effect: "allow" }] } };

		it("judges a write through an unloaded node at once, exactly as on a loaded node", async () => {
			const options = {
				permissions: {
					rules: [
						{ caller: "writer.**", target: "holder.**:write", effect: "allow" },
						{ caller: "writer.**", target: "holder.deep.inner.secret:write", effect: "deny" }
					]
				}
			};
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode, options);
				reports[mode] = await withSuppressedSlothletErrorOutput(async () => ({
					intruder: await api.intruder.ops.assign("byIntruder", 1),
					denied: await api.writer.ops.assign("secret", 1),
					granted: await api.writer.ops.assign("byWriter", 1)
				}));
				const inner = await api.holder.deep.inner;
				reports[mode].landed = [inner.byIntruder, inner.secret, inner.byWriter];
				await api.slothlet.shutdown();
				api = null;
			}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.lazy).toEqual({
				intruder: "LOOSE_SET_NOT_OWNED",
				denied: "PERMISSION_DENIED",
				granted: "done",
				landed: [undefined, undefined, 1]
			});
		});

		it("judges closing an unloaded node at once and closes it as the module that closed it, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				const run = {};
				for (const [who, close] of [
					["owner", () => api.holder.owner.closeOwnInner("freeze")],
					["granted", () => api.writer.ops.close("seal")],
					["intruder", () => api.intruder.ops.close("freeze")]
				]) {
					await load(mode, grant);
					const made = await withSuppressedSlothletErrorOutput(close);
					run[who] = [made, lockState(await api.holder.deep.inner)];
					await api.slothlet.shutdown();
					api = null;
				}
				reports[mode] = run;
			}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.lazy).toEqual({
				owner: ["done", "frozen"],
				granted: ["done", "sealed"],
				intruder: ["LOOSE_SET_NOT_OWNED", "open"]
			});
		});

		it("refuses a callable `then` a module defines through an unloaded node with the code eager mode gives", async () => {
			const codes = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode, grant);
				codes[mode] = await withSuppressedSlothletErrorOutput(async () => [
					await api.writer.ops.defineThen(),
					await api.intruder.ops.defineThen()
				]);
				await api.slothlet.shutdown();
				api = null;
			}
			expect(codes.lazy).toEqual(codes.eager);
			expect(codes.lazy).toEqual(["API_MEMBER_THEN_RESERVED", "API_MEMBER_THEN_RESERVED"]);
		});

		it("makes each queued write as the one who made it, whoever loads the node", async () => {
			await load("lazy", grant);
			expect(await api.writer.ops.assign("byWriter", 1)).toBe("done");
			api.holder.deep.inner.byHost = 2;
			// The intruder may neither write here nor have its standing used for the writes queued.
			expect(await withSuppressedSlothletErrorOutput(() => api.intruder.ops.touch())).toBe(true);
			const inner = await api.holder.deep.inner;
			expect([inner.byWriter, inner.byHost]).toEqual([1, 2]);
		});

		it("keeps module code off the framework's keys on an unloaded node with permissions off, as on a loaded one", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				reports[mode] = await withSuppressedSlothletErrorOutput(() => api.writer.ops.assign("____state", 1));
				await api.slothlet.shutdown();
				api = null;
			}
			expect(reports.lazy).toBe(reports.eager);
			expect(reports.lazy).not.toBe("done");
		});

		it("reads a definition made with its flags over a member the node's own load provides, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"])
				for (const permitted of [false, true]) {
					await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
					// `inner` is the name the node's own load provides; a definition of it, made while the node has
					// not loaded, replaces the member with the flags it was made with — the exact descriptor the
					// same definition leaves on a loaded node, as in plain JavaScript (#1256).
					const made = outcome(() =>
						Object.defineProperty(api.holder.deep, "inner", { value: 5, writable: false, enumerable: true, configurable: true })
					);
					const deep = await api.holder.deep;
					const descriptor = Object.getOwnPropertyDescriptor(deep, "inner");
					reports[mode] ??= {};
					reports[mode][permitted ? "on" : "off"] = {
						made,
						writable: descriptor?.writable,
						enumerable: descriptor?.enumerable,
						configurable: descriptor?.configurable,
						inner: deep.inner
					};
					await api.slothlet.shutdown();
					api = null;
				}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.off).toMatchObject({ made: "done", writable: false, enumerable: true, configurable: true, inner: 5 });
			expect(reports.eager.on).toMatchObject({ made: "done", writable: false, enumerable: true, configurable: true, inner: 5 });
		});

		it("reads a definition made with its enumerability over a member the node's own load provides, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"])
				for (const permitted of [false, true]) {
					await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
					const made = outcome(() =>
						Object.defineProperty(api.holder.deep, "inner", { value: 5, writable: true, enumerable: false, configurable: true })
					);
					const deep = await api.holder.deep;
					const descriptor = Object.getOwnPropertyDescriptor(deep, "inner");
					reports[mode] ??= {};
					reports[mode][permitted ? "on" : "off"] = {
						made,
						writable: descriptor?.writable,
						enumerable: descriptor?.enumerable,
						configurable: descriptor?.configurable,
						inner: deep.inner
					};
					await api.slothlet.shutdown();
					api = null;
				}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.off).toMatchObject({ made: "done", writable: true, enumerable: false, configurable: true, inner: 5 });
			expect(reports.eager.on).toMatchObject({ made: "done", writable: true, enumerable: false, configurable: true, inner: 5 });
		});

		it("keeps an accessor defined while the node was unloaded across a whole-instance reload, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"])
				for (const permitted of [false, true]) {
					await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
					const made = outcome(() =>
						Object.defineProperty(api.holder.deep, "inner", { get: () => 7, enumerable: true, configurable: true })
					);
					const deep = await api.holder.deep;
					const before = { made, inner: deep.inner, accessor: typeof Object.getOwnPropertyDescriptor(deep, "inner")?.get };
					await api.slothlet.reload();
					// A definition is a runtime write, and a runtime write is kept across a reload in both modes:
					// the accessor stands, and the member the module provides stays under it.
					const reloaded = await api.holder.deep;
					await reloaded.inner;
					const descriptor = Object.getOwnPropertyDescriptor(reloaded, "inner");
					reports[mode] ??= {};
					reports[mode][permitted ? "on" : "off"] = {
						before,
						after: { accessor: typeof descriptor?.get, member: typeof descriptor?.value }
					};
					await api.slothlet.shutdown();
					api = null;
				}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.off).toMatchObject({
				before: { made: "done", inner: 7, accessor: "function" },
				after: { accessor: "function", member: "undefined" }
			});
		});

		it("keeps an accessor defined while the node was unloaded across the node's module reloading, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"])
				for (const permitted of [false, true]) {
					await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
					const made = outcome(() =>
						Object.defineProperty(api.holder.deep, "inner", { get: () => 7, enumerable: true, configurable: true })
					);
					const deep = await api.holder.deep;
					const before = { made, inner: deep.inner, accessor: typeof Object.getOwnPropertyDescriptor(deep, "inner")?.get };
					await api.slothlet.api.reload("holder");
					const reloaded = await api.holder.deep;
					await reloaded.inner;
					const descriptor = Object.getOwnPropertyDescriptor(reloaded, "inner");
					reports[mode] ??= {};
					reports[mode][permitted ? "on" : "off"] = {
						before,
						after: { accessor: typeof descriptor?.get, member: typeof descriptor?.value }
					};
					await api.slothlet.shutdown();
					api = null;
				}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.off).toMatchObject({
				before: { made: "done", inner: 7, accessor: "function" },
				after: { accessor: "function", member: "undefined" }
			});
		});

		it("keeps an accessor defined while the node was unloaded even when the module reloads first, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"])
				for (const permitted of [false, true]) {
					await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
					const made = outcome(() =>
						Object.defineProperty(api.holder.deep, "inner", { get: () => 7, enumerable: true, configurable: true })
					);
					// The node has not loaded; the queued accessor rides the reload into the loaded node and
					// stands there, as a definition on the loaded node does (#1256 round 6).
					await api.slothlet.api.reload("holder");
					const reloaded = await api.holder.deep;
					await reloaded.inner;
					const descriptor = Object.getOwnPropertyDescriptor(reloaded, "inner");
					reports[mode] ??= {};
					reports[mode][permitted ? "on" : "off"] = {
						before: { made },
						after: { accessor: typeof descriptor?.get, member: typeof descriptor?.value }
					};
					await api.slothlet.shutdown();
					api = null;
				}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.off).toMatchObject({ before: { made: "done" }, after: { accessor: "function", member: "undefined" } });
		});

		it("keeps a definition made with its flags across a whole-instance reload, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"])
				for (const permitted of [false, true]) {
					await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
					const made = outcome(() =>
						Object.defineProperty(api.holder.deep, "inner", { value: 5, writable: false, enumerable: true, configurable: true })
					);
					const deep = await api.holder.deep;
					const before = { made, inner: deep.inner, writable: Object.getOwnPropertyDescriptor(deep, "inner")?.writable };
					await api.slothlet.reload();
					const reloaded = await api.holder.deep;
					const descriptor = Object.getOwnPropertyDescriptor(reloaded, "inner");
					reports[mode] ??= {};
					reports[mode][permitted ? "on" : "off"] = { before, after: { inner: reloaded.inner, writable: descriptor?.writable } };
					await api.slothlet.shutdown();
					api = null;
				}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.off).toMatchObject({
				before: { made: "done", inner: 5, writable: false },
				after: { inner: 5, writable: false }
			});
		});

		it("keeps a definition made with its flags across the node's module reloading, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"])
				for (const permitted of [false, true]) {
					await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
					const made = outcome(() =>
						Object.defineProperty(api.holder.deep, "inner", { value: 5, writable: false, enumerable: true, configurable: true })
					);
					const deep = await api.holder.deep;
					const before = { made, inner: deep.inner, writable: Object.getOwnPropertyDescriptor(deep, "inner")?.writable };
					await api.slothlet.api.reload("holder");
					const reloaded = await api.holder.deep;
					const descriptor = Object.getOwnPropertyDescriptor(reloaded, "inner");
					reports[mode] ??= {};
					reports[mode][permitted ? "on" : "off"] = { before, after: { inner: reloaded.inner, writable: descriptor?.writable } };
					await api.slothlet.shutdown();
					api = null;
				}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.off).toMatchObject({
				before: { made: "done", inner: 5, writable: false },
				after: { inner: 5, writable: false }
			});
		});

		it("keeps a definition made with its flags when another module is added afterwards, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"])
				for (const permitted of [false, true]) {
					await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
					const made = outcome(() =>
						Object.defineProperty(api.holder.deep, "inner", { value: 5, writable: false, enumerable: true, configurable: true })
					);
					const deep = await api.holder.deep;
					const before = { made, inner: deep.inner, writable: Object.getOwnPropertyDescriptor(deep, "inner")?.writable };
					await api.slothlet.api.add("extra", path.join(FIXTURE, "base"), { id: "extra" });
					const after = await api.holder.deep;
					const descriptor = Object.getOwnPropertyDescriptor(after, "inner");
					reports[mode] ??= {};
					reports[mode][permitted ? "on" : "off"] = { before, after: { inner: after.inner, writable: descriptor?.writable } };
					await api.slothlet.shutdown();
					api = null;
				}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.off).toMatchObject({
				before: { made: "done", inner: 5, writable: false },
				after: { inner: 5, writable: false }
			});
		});

		it("completes a partial definition over a member the node's own load provides, as eager mode does", async () => {
			const reports = {};
			const shapes = [
				["enumerable", { enumerable: false }],
				["writable", { writable: false }],
				["bare", {}]
			];
			for (const mode of ["eager", "lazy"])
				for (const permitted of [false, true])
					for (const [shape, descriptor] of shapes) {
						await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
						// A partial definition names flags alone: it completes from the member the load provides,
						// the member keeps its place with the flags it is given, as defineProperty completes from
						// an existing member (#1256).
						const made = outcome(() => Object.defineProperty(api.holder.deep, "inner", { __proto__: null, ...descriptor }));
						const deep = await api.holder.deep;
						await deep.inner;
						const member = Object.getOwnPropertyDescriptor(deep, "inner");
						reports[mode] ??= {};
						reports[mode][permitted ? "on" : "off"] ??= {};
						reports[mode][permitted ? "on" : "off"][shape] = {
							made,
							node: typeof member?.value === "object" && member.value !== null,
							writable: member?.writable,
							enumerable: member?.enumerable,
							configurable: member?.configurable
						};
						await api.slothlet.shutdown();
						api = null;
					}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.off).toMatchObject({
				enumerable: { made: "done", node: true, writable: true, enumerable: false, configurable: true },
				writable: { made: "done", node: true, writable: false, enumerable: true, configurable: true },
				bare: { made: "done", node: true, writable: true, enumerable: true, configurable: true }
			});
		});

		it("completes a definition that leaves its flags out from the member the load provides, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"])
				for (const permitted of [false, true]) {
					await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
					// A definition that names no flags is completed at the load from the member the load provides,
					// never from what the define made on the unloaded node: a member made over a missing one holds
					// a missing member's defaults, which would keep the module's own enumerability from the member
					// (#1256 review).
					const made = outcome(() => Object.defineProperty(api.holder.deep, "cfg", { value: 5 }));
					const deep = await api.holder.deep;
					const member = Object.getOwnPropertyDescriptor(deep, "cfg");
					reports[mode] ??= {};
					reports[mode][permitted ? "on" : "off"] = {
						made,
						value: member?.value,
						writable: member?.writable,
						enumerable: member?.enumerable,
						configurable: member?.configurable
					};
					await api.slothlet.shutdown();
					api = null;
				}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.off).toMatchObject({ made: "done", value: 5, writable: true, enumerable: true, configurable: true });
		});

		it("completes an accessor that leaves its flags out from the member the load provides, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"])
				for (const permitted of [false, true]) {
					await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
					const made = outcome(() => Object.defineProperty(api.holder.deep, "cfg", { get: () => 7 }));
					const deep = await api.holder.deep;
					const member = Object.getOwnPropertyDescriptor(deep, "cfg");
					reports[mode] ??= {};
					reports[mode][permitted ? "on" : "off"] = {
						made,
						getter: typeof member?.get,
						setter: typeof member?.set,
						enumerable: member?.enumerable,
						configurable: member?.configurable
					};
					await api.slothlet.shutdown();
					api = null;
				}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.off).toMatchObject({
				made: "done",
				getter: "function",
				setter: "undefined",
				enumerable: true,
				configurable: true
			});
		});

		it("keeps a provided member's enumerability when an accessor definition leaves it out, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"])
				for (const permitted of [false, true]) {
					await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
					const made = outcome(() => Object.defineProperty(api.holder.deep, "cfg", { get: () => 7, set() {}, configurable: true }));
					const deep = await api.holder.deep;
					const member = Object.getOwnPropertyDescriptor(deep, "cfg");
					reports[mode] ??= {};
					reports[mode][permitted ? "on" : "off"] = {
						made,
						getter: typeof member?.get,
						setter: typeof member?.set,
						enumerable: member?.enumerable,
						configurable: member?.configurable
					};
					await api.slothlet.shutdown();
					api = null;
				}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.off).toMatchObject({
				made: "done",
				getter: "function",
				setter: "function",
				enumerable: true,
				configurable: true
			});
		});

		it("leaves the member the module's own after a restart settles, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const made = outcome(() => Object.defineProperty(api.holder.deep, "cfg", { value: 5 }));
				// What the member is answers once the restart has settled: a restart carries nothing over, so the
				// member is the module's own again. The restart rebuilds from the config, so the runtime mount is
				// added again for the member to be read (#1256 review).
				await api.slothlet.restart();
				await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
				const deep = await api.holder.deep;
				const member = Object.getOwnPropertyDescriptor(deep, "cfg");
				reports[mode] = {
					made,
					// The member is the module's own namespace again; the node it fronts is this instance's, so the
					// reports carry what it is, not the node itself (#1256 review).
					node: typeof member?.value === "object" && member.value !== null,
					writable: member?.writable,
					enumerable: member?.enumerable,
					configurable: member?.configurable
				};
				await api.slothlet.shutdown();
				api = null;
			}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager).toMatchObject({ made: "done", node: true, writable: true, enumerable: true, configurable: true });
		});

		it("leaves a definition made while the node's load is in flight to the node, as base does", async () => {
			const gate = Symbol.for("slothlet.test.i653.gate");
			let open;
			globalThis[gate] = new Promise((resolve) => {
				open = resolve;
			});
			try {
				await load("lazy");
				await api.slothlet.api.add("slow", path.join(FIXTURE, "slow"), { id: "slow" });
				// The node's load is in flight when the definition is made: the node takes it as it took defines
				// before anything was recorded for it — the member a define over a missing one makes, reported as
				// the node holds it (#1256 review).
				const loading = api.slow.hold.wait;
				const made = outcome(() => Object.defineProperty(api.slow.hold, "waited", { enumerable: false }));
				open();
				await loading;
				const member = Object.getOwnPropertyDescriptor(api.slow.hold, "waited");
				expect(made).toBe("done");
				expect(member).toMatchObject({ value: undefined, writable: false, enumerable: false, configurable: false });
			} finally {
				open();
				delete globalThis[gate];
			}
			await api.slothlet.shutdown();
			api = null;
		});

		it("completes a partial definition over a name the load does not provide, as base does", async () => {
			const shapes = [
				["penum", { enumerable: false }, undefined],
				["pwrit", { writable: false }, undefined],
				["bare", {}, undefined],
				["valOnly", { value: 5 }, 5]
			];
			await load("lazy");
			for (const [key, descriptor, value] of shapes) {
				const made = outcome(() => Object.defineProperty(api.holder.deep, key, { __proto__: null, ...descriptor }));
				const deep = await api.holder.deep;
				const member = Object.getOwnPropertyDescriptor(deep, key);
				// A name the load provides none of takes what a define over a missing member creates (#1256 review).
				expect(made).toBe("done");
				expect(member).toMatchObject({ value, writable: false, enumerable: false, configurable: false });
				await api.slothlet.shutdown();
				api = null;
				await load("lazy");
			}
		});

		it("applies a partial definition made before a failed load when the node loads, as eager mode does", async () => {
			const reports = {};
			let lazyFailed;
			for (const mode of ["eager", "lazy"]) {
				api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true });
				await api.slothlet.api.add("broken", path.join(FIXTURE, "broken"), { id: "broken" });
				globalThis[BREAK] = mode === "lazy";
				// The definition starts the node's load, which fails; the record waits for the next one, and a
				// reload that builds the node afresh takes it along, as the same definition on the loaded node is
				// kept by the reload.
				const made = outcome(() => Object.defineProperty(api.broken.deep, "bad", { enumerable: false }));
				if (mode === "lazy") lazyFailed = await withSuppressedSlothletErrorOutput(() => settled(api.broken.deep));
				delete globalThis[BREAK];
				await api.slothlet.api.reload("broken");
				const loaded = await api.broken.deep;
				const member = Object.getOwnPropertyDescriptor(loaded, "bad");
				reports[mode] = {
					made,
					writable: member?.writable,
					enumerable: member?.enumerable,
					configurable: member?.configurable
				};
				await api.slothlet.shutdown();
				api = null;
			}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.lazy.made).toBe("done");
			expect(lazyFailed).not.toBe("ok");
		});

		it("reads a queued definition of a member the node's own load provides, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const inner = api.holder.deep.inner;
				const made = outcome(() =>
					Object.defineProperty(inner, "leaf", { value: 5, enumerable: true, configurable: true, writable: true })
				);
				const loaded = await inner;
				reports[mode] = { made, leaf: loaded.leaf };
				await api.slothlet.shutdown();
				api = null;
			}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.lazy).toMatchObject({ made: "done", leaf: 5 });
		});
	});
});

describe.each([{ runtime: "async" }, { runtime: "live" }])("a definition in the reader's queue (#1256) — $runtime", ({ runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the base module and mount the holder.
	 * @param {"eager"|"lazy"} mode - The instance's mode.
	 * @param {object} [options] - More configuration.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(mode, options = {}) {
		api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, diagnostics: true, ...options });
		await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
		return api;
	}

	/**
	 * A descriptor reduced to the fields a report carries, with accessor kinds noted.
	 * @param {object} node - The node to read the member of.
	 * @param {string} prop - The member.
	 * @returns {object|undefined} The member's descriptor, or undefined when it is not there.
	 */
	function described(node, prop) {
		const descriptor = Object.getOwnPropertyDescriptor(node, prop);
		return (
			descriptor && {
				value: descriptor.value,
				writable: descriptor.writable,
				enumerable: descriptor.enumerable,
				configurable: descriptor.configurable,
				get: "get" in descriptor,
				set: "set" in descriptor
			}
		);
	}

	it("answers a definition's descriptor and `in` before the load, as eager mode does", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const deep = api.holder.deep;
			const made = outcome(() => Object.defineProperty(deep, "alpha", { value: 5, writable: true, enumerable: false, configurable: true }));
			// The descriptor and `in` answer the definition before anything has awaited the node, as they answer
			// it on the loaded one (#1256): the member is there to the reader who defined it.
			reports[mode] = {
				made,
				has: "alpha" in deep,
				before: described(deep, "alpha"),
				after: described(await deep, "alpha")
			};
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager).toMatchObject({
			made: "done",
			has: true,
			before: { value: 5, writable: true, enumerable: false, configurable: true, get: false, set: false },
			after: { value: 5, writable: true, enumerable: false, configurable: true, get: false, set: false }
		});
	});

	it("folds a second definition into the first, field by field, as eager mode does", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const deep = api.holder.deep;
			const errs = [];
			// A value and enumerability, then writability: the second names one field, and the first's stand.
			errs.push(outcome(() => Object.defineProperty(deep, "a1", { value: 5, enumerable: false })));
			errs.push(outcome(() => Object.defineProperty(deep, "a1", { writable: false })));
			// Enumerability, then a value: the member the first made is not configurable, and a value cannot
			// go over it, as in plain JavaScript.
			errs.push(outcome(() => Object.defineProperty(deep, "a2", { enumerable: false })));
			errs.push(outcome(() => Object.defineProperty(deep, "a2", { value: 5 })));
			// An accessor, then a value: the value replaces the accessor, completed from what it named.
			errs.push(
				outcome(() =>
					Object.defineProperty(deep, "a3", {
						get() {
							return 7;
						},
						enumerable: true,
						configurable: true
					})
				)
			);
			errs.push(outcome(() => Object.defineProperty(deep, "a3", { value: 5 })));
			// A member that is not there yet, completed as a definition of one completes, then its enumerability.
			errs.push(outcome(() => Object.defineProperty(deep, "a4", { value: 5, configurable: true, writable: true })));
			errs.push(outcome(() => Object.defineProperty(deep, "a4", { enumerable: true })));
			const loaded = await deep;
			reports[mode] = {
				errs,
				a1: described(loaded, "a1"),
				a2: described(loaded, "a2"),
				a3: described(loaded, "a3"),
				a4: described(loaded, "a4")
			};
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager.a1).toMatchObject({ value: 5, writable: false, enumerable: false, configurable: false, get: false, set: false });
		expect(reports.eager.a2).toMatchObject({ writable: false, enumerable: false, configurable: false, get: false, set: false });
		expect(reports.eager.a2.value).toBeUndefined();
		expect(reports.eager.a3).toMatchObject({ value: 5, writable: false, enumerable: true, configurable: true, get: false, set: false });
		expect(reports.eager.a4).toMatchObject({ value: 5, writable: true, enumerable: true, configurable: true, get: false, set: false });
		expect(reports.eager.errs[3]).toBe("TypeError");
	});

	it("makes a definition behind a queued removal, and lands the member where the definition puts it, as eager mode does", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const deep = api.holder.deep;
			// The removal is queued for the load, and the definition made after it stands: the member ends as
			// the defined one, and the load does not replay the removal over it (#653).
			const removed = outcome(() => {
				delete deep.ctx;
			});
			const defined = outcome(() => Object.defineProperty(deep, "ctx", { value: 5, writable: true, enumerable: true, configurable: true }));
			const listed = Object.keys(deep);
			const loaded = await deep;
			reports[mode] = { removed, defined, listed, ctx: described(loaded, "ctx") };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager).toMatchObject({
			removed: "done",
			defined: "done",
			ctx: { value: 5, writable: true, enumerable: true, configurable: true, get: false, set: false }
		});
		// The member lists where the definition put it — after the scan's members — as the loaded folder lists
		// it: only a deletion before the latest write moves a member.
		expect(reports.eager.listed[reports.eager.listed.length - 1]).toBe("ctx");
	});

	it("makes a write behind a definition, and refuses one the definition leaves read-only, as eager mode does", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const deep = api.holder.deep;
			const errs = [];
			// A write behind a writable definition lands after it, as the order they were made in says.
			errs.push(outcome(() => Object.defineProperty(deep, "c1", { value: 5, writable: true, enumerable: true, configurable: true })));
			errs.push(
				outcome(() => {
					deep.c1 = 6;
				})
			);
			// A write behind a read-only definition is refused, and the member stays as the definition left it.
			errs.push(outcome(() => Object.defineProperty(deep, "c2", { value: 5, writable: false, enumerable: true, configurable: true })));
			errs.push(
				outcome(() => {
					deep.c2 = 6;
				})
			);
			// A write behind a getter-only accessor is refused, and the accessor stands.
			errs.push(
				outcome(() =>
					Object.defineProperty(deep, "c3", {
						get() {
							return 7;
						},
						enumerable: true,
						configurable: true
					})
				)
			);
			errs.push(
				outcome(() => {
					deep.c3 = 6;
				})
			);
			const loaded = await deep;
			reports[mode] = { errs, c1: described(loaded, "c1"), c2: described(loaded, "c2"), c3: described(loaded, "c3") };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager.c1).toMatchObject({ value: 6, writable: true, enumerable: true, configurable: true, get: false, set: false });
		expect(reports.eager.c2).toMatchObject({ value: 5, writable: false, enumerable: true, configurable: true, get: false, set: false });
		expect(reports.eager.c3).toMatchObject({ get: true, set: true, enumerable: true, configurable: true });
		expect(reports.eager.errs[3]).toBe("TypeError");
		expect(reports.eager.errs[5]).toBe("TypeError");
	});

	it("keeps a definition made before the load across a reload, as eager mode does", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const deep = api.holder.deep;
			const made = outcome(() => Object.defineProperty(deep, "d1", { value: 5, writable: false, enumerable: false, configurable: true }));
			await api.slothlet.reload();
			const whole = described(await api.holder.deep, "d1");
			// A reload of the node's own module keeps it the same way.
			await api.slothlet.api.reload("holder");
			const own = described(await api.holder.deep, "d1");
			reports[mode] = { made, whole, own };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager.made).toBe("done");
		expect(reports.eager.whole).toMatchObject({ value: 5, enumerable: false, configurable: true, get: false, set: false });
		expect(reports.eager.own).toEqual(reports.eager.whole);
	});

	it("turns a partial writable over a queued accessor into a data member, as eager mode does", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"]) {
			await load(mode);
			const deep = api.holder.deep;
			// The accessor is queued first; a definition naming only `writable` redefines the member as data,
			// completed as a definition over an accessor completes: value undefined, and what it named.
			const first = outcome(() =>
				Object.defineProperty(deep, "e1", {
					get() {
						return 7;
					},
					enumerable: true,
					configurable: true
				})
			);
			const second = outcome(() => Object.defineProperty(deep, "e1", { writable: true }));
			const loaded = await deep;
			reports[mode] = { first, second, e1: described(loaded, "e1") };
			await api.slothlet.shutdown();
			api = null;
		}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager).toMatchObject({
			first: "done",
			second: "done",
			e1: { value: undefined, writable: true, enumerable: true, configurable: true, get: false, set: false }
		});
	});

	it("judges a definition holding an object against the member the load provides, as eager mode does", async () => {
		const reports = {};
		for (const mode of ["eager", "lazy"])
			for (const permitted of [false, true]) {
				await load(mode, permitted ? { permissions: { rules: [{ caller: "**", target: "**:write", effect: "allow" }] } } : {});
				const deep = api.holder.deep;
				// `inner` is the name the node's own load provides: a definition of it holding an object is
				// judged as one on the loaded node is — the member it provides is there to be replaced — and
				// not against the member that is not there yet (#1256).
				const made = outcome(() => Object.defineProperty(deep, "inner", { value: { b: 2 }, enumerable: false }));
				const loaded = await deep;
				const inner = loaded.inner;
				reports[mode] ??= {};
				reports[mode][permitted ? "on" : "off"] = {
					made,
					descriptor: described(loaded, "inner"),
					b: inner && typeof inner === "object" ? inner.b : inner
				};
				await api.slothlet.shutdown();
				api = null;
			}
		expect(reports.lazy).toEqual(reports.eager);
		expect(reports.eager.off).toMatchObject({
			made: "done",
			descriptor: { enumerable: false, configurable: true, get: false, set: false }
		});
		expect(reports.eager.on).toMatchObject({ made: "done", descriptor: { enumerable: false, configurable: true, get: false, set: false } });
		expect(reports.eager.off.b).toBe(2);
		expect(reports.eager.on.b).toBe(2);
	});
});

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"the queue answers and lists for its reader (#1256 round 6) — $runtime",
	({ runtime }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the base module and mount the holder.
		 * @param {"eager"|"lazy"} mode - The instance's mode.
		 * @param {object} [options] - More configuration.
		 * @returns {Promise<object>} The composed api.
		 */
		async function load(mode, options = {}) {
			api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, diagnostics: true, ...options });
			await api.slothlet.api.add("holder", path.join(FIXTURE, "holder"), { id: "holder" });
			return api;
		}

		/**
		 * A descriptor reduced to the fields a report carries, with accessor kinds noted.
		 * @param {object} node - The node to read the member of.
		 * @param {string} prop - The member.
		 * @returns {object|undefined} The member's descriptor, or undefined when it is not there.
		 */
		function described(node, prop) {
			const descriptor = Object.getOwnPropertyDescriptor(node, prop);
			return (
				descriptor && {
					value: descriptor.value,
					writable: descriptor.writable,
					enumerable: descriptor.enumerable,
					configurable: descriptor.configurable,
					get: "get" in descriptor,
					set: "set" in descriptor
				}
			);
		}

		describe.each([
			["permissions off", {}],
			["an allow rule", { permissions: { rules: [{ caller: "writer.**", target: "holder.**:write", effect: "allow" }] } }]
		])("host reads and listings before the load — %s", (_label, options) => {
			it("answers a queued definition's read before the load, for a new member and one the load provides", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const deep = api.holder.deep;
					const madeAlpha = outcome(() =>
						Object.defineProperty(deep, "alpha", { value: 5, writable: true, enumerable: true, configurable: true })
					);
					const madeCtx = outcome(() =>
						Object.defineProperty(deep, "ctx", { value: 5, writable: true, enumerable: true, configurable: true })
					);
					const beforeAlpha = deep.alpha;
					const beforeCtx = deep.ctx;
					const loaded = await deep;
					reports[mode] = { madeAlpha, madeCtx, beforeAlpha, beforeCtx, afterAlpha: loaded.alpha, afterCtx: loaded.ctx };
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({
					madeAlpha: "done",
					madeCtx: "done",
					beforeAlpha: 5,
					beforeCtx: 5,
					afterAlpha: 5,
					afterCtx: 5
				});
			});

			it("lists a queued member where the load puts it, in keys, for-in, spread and the descriptors", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const deep = api.holder.deep;
					const made = outcome(() =>
						Object.defineProperty(deep, "alpha", { value: 5, writable: true, enumerable: true, configurable: true })
					);
					const listed = Object.keys(deep);
					const iterated = [];
					for (const key in deep) iterated.push(key);
					const spread = { ...deep };
					const descriptors = Object.getOwnPropertyDescriptors(deep);
					reports[mode] = {
						made,
						listed,
						iterated,
						has: "alpha" in deep,
						spreadHas: "alpha" in spread,
						described: Boolean(descriptors.alpha),
						alphaValue: spread.alpha
					};
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({
					made: "done",
					listed: ["cfg", "ctx", "inner", "alpha"],
					iterated: ["cfg", "ctx", "inner", "alpha"],
					has: true,
					spreadHas: true,
					described: true,
					alphaValue: 5
				});
			});

			it("lists a queued symbol member where the load puts it", async () => {
				const reports = {};
				const SYM = Symbol("queued");
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const deep = api.holder.deep;
					const made = outcome(() => Object.defineProperty(deep, SYM, { value: 1, writable: true, enumerable: true, configurable: true }));
					const symbols = Object.getOwnPropertySymbols(deep);
					const before = deep[SYM];
					const loaded = await deep;
					reports[mode] = { made, listed: symbols.includes(SYM), before, after: loaded[SYM] };
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({ made: "done", listed: true, before: 1, after: 1 });
			});

			it("describes a queued definition that fixes the member, without the proxy refusing it", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const deep = api.holder.deep;
					const made = outcome(() => Object.defineProperty(deep, "a", { value: 5 }));
					const describedBefore = Object.getOwnPropertyDescriptor(deep, "a");
					const has = "a" in deep;
					const loaded = await deep;
					reports[mode] = {
						made,
						has,
						before: describedBefore && {
							value: describedBefore.value,
							writable: describedBefore.writable,
							enumerable: describedBefore.enumerable,
							configurable: describedBefore.configurable
						},
						after: described(loaded, "a")
					};
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({
					made: "done",
					has: true,
					before: { value: 5, writable: false, enumerable: false, configurable: false },
					after: { value: 5, writable: false, enumerable: false, configurable: false }
				});
			});

			it("reads a queued write before the load", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const deep = api.holder.deep;
					const made = outcome(() => {
						deep.z = 1;
					});
					const before = deep.z;
					const loaded = await deep;
					reports[mode] = { made, before, after: loaded.z };
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({ made: "done", before: 1, after: 1 });
			});

			it("leaves a member the load provides where it was when a definition remakes it", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const deep = api.holder.deep;
					const made = outcome(() =>
						Object.defineProperty(deep, "inner", { value: { b: 2 }, writable: true, enumerable: true, configurable: true })
					);
					const before = Object.keys(deep);
					const loaded = await deep;
					const after = Object.keys(loaded);
					reports[mode] = { made, before, after, b: loaded.inner && typeof loaded.inner === "object" ? loaded.inner.b : loaded.inner };
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({
					made: "done",
					before: ["cfg", "ctx", "inner"],
					after: ["cfg", "ctx", "inner"],
					b: 2
				});
			});

			it("puts a member the load does not provide at the end of the listing", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const deep = api.holder.deep;
					const made = outcome(() =>
						Object.defineProperty(deep, "objx", { value: {}, writable: true, enumerable: true, configurable: true })
					);
					const before = Object.keys(deep);
					const loaded = await deep;
					const after = Object.keys(loaded);
					reports[mode] = { made, before, after };
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({
					made: "done",
					before: ["cfg", "ctx", "inner", "objx"],
					after: ["cfg", "ctx", "inner", "objx"]
				});
			});

			it("keeps a written-then-defined member at the end, and reads the queued write before the load", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const deep = api.holder.deep;
					const wrote = outcome(() => {
						deep.z = 1;
					});
					const made = outcome(() => Object.defineProperty(deep, "z", { enumerable: false, writable: true, configurable: true }));
					const beforeKeys = Object.keys(deep);
					const beforeRead = deep.z;
					const loaded = await deep;
					reports[mode] = { wrote, made, beforeKeys, beforeRead, afterKeys: Object.keys(loaded), after: described(loaded, "z") };
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({
					wrote: "done",
					made: "done",
					// The definition leaves the member non-enumerable, so the listing the node answers — before
					// the load as after it — names it no more, as the loaded folder's does.
					beforeKeys: ["cfg", "ctx", "inner"],
					beforeRead: 1,
					afterKeys: ["cfg", "ctx", "inner"],
					after: { value: 1, writable: true, enumerable: false, configurable: true, get: false, set: false }
				});
			});

			it("ends a delete-define sequence on an existing member at the end, reading the last definition's value", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const deep = api.holder.deep;
					const errs = [];
					errs.push(
						outcome(() => {
							delete deep.cfg;
						})
					);
					errs.push(outcome(() => Object.defineProperty(deep, "cfg", { value: 1, writable: true, enumerable: true, configurable: true })));
					errs.push(
						outcome(() => {
							delete deep.cfg;
						})
					);
					errs.push(outcome(() => Object.defineProperty(deep, "cfg", { value: 2, writable: true, enumerable: true, configurable: true })));
					errs.push(
						outcome(() => {
							delete deep.cfg;
						})
					);
					errs.push(outcome(() => Object.defineProperty(deep, "cfg", { value: 3, writable: true, enumerable: true, configurable: true })));
					const beforeKeys = Object.keys(deep);
					const beforeRead = deep.cfg;
					const loaded = await deep;
					reports[mode] = { errs, beforeKeys, beforeRead, afterKeys: Object.keys(loaded), after: loaded.cfg };
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({
					errs: ["done", "done", "done", "done", "done", "done"],
					beforeKeys: ["ctx", "inner", "cfg"],
					beforeRead: 3,
					afterKeys: ["ctx", "inner", "cfg"],
					after: 3
				});
			});

			it("ends a write-delete-define-write sequence on an existing member at the end, reading the last write", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const deep = api.holder.deep;
					const errs = [];
					errs.push(
						outcome(() => {
							deep.ctx = 1;
						})
					);
					errs.push(
						outcome(() => {
							delete deep.ctx;
						})
					);
					errs.push(outcome(() => Object.defineProperty(deep, "ctx", { value: 2, writable: true, enumerable: true, configurable: true })));
					errs.push(
						outcome(() => {
							deep.ctx = 3;
						})
					);
					const beforeKeys = Object.keys(deep);
					const beforeRead = deep.ctx;
					const loaded = await deep;
					reports[mode] = { errs, beforeKeys, beforeRead, afterKeys: Object.keys(loaded), after: loaded.ctx };
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({
					errs: ["done", "done", "done", "done"],
					beforeKeys: ["cfg", "inner", "ctx"],
					beforeRead: 3,
					afterKeys: ["cfg", "inner", "ctx"],
					after: 3
				});
			});

			it("keeps a definition of a member the load provides, and a new accessor, across a reload of the folder", async () => {
				const reports = {};
				// The value a node holds is described per reader: a module function in it is bound to whoever
				// reads it, so eager's and lazy's are two bindings of the same member, never one object. The
				// row pins the value's shape, not the reader's binding (#1256 round 6).
				const shape = (value) =>
					value && Object.fromEntries(Object.keys(value).map((key) => [key, typeof Object.getOwnPropertyDescriptor(value, key)?.value]));
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const deep = api.holder.deep;
					const cfg = outcome(() => Object.defineProperty(deep, "cfg", { enumerable: false }));
					const d2 = outcome(() =>
						Object.defineProperty(deep, "d2", {
							get() {
								return 7;
							},
							enumerable: true,
							configurable: true
						})
					);
					await api.slothlet.api.reload("holder");
					const loaded = await api.holder.deep;
					const cfgDescriptor = described(loaded, "cfg");
					reports[mode] = {
						cfg,
						d2made: d2,
						cfgDescriptor: cfgDescriptor && { ...cfgDescriptor, value: shape(cfgDescriptor.value) },
						d2: loaded.d2
					};
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({
					cfg: "done",
					d2made: "done",
					cfgDescriptor: {
						enumerable: false,
						get: false,
						set: false,
						value: { frozen: "object", getterOnly: "object", guarded: "object", plain: "object" }
					},
					d2: 7
				});
			});

			it("lists a member a queued removal came before where the reload leaves it", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const deep = api.holder.deep;
					const removed = outcome(() => {
						delete deep.ctx;
					});
					const made = outcome(() =>
						Object.defineProperty(deep, "ctx", { value: 1, writable: true, enumerable: true, configurable: true })
					);
					await api.slothlet.api.reload("holder");
					const loaded = await api.holder.deep;
					reports[mode] = { removed, made, after: Object.keys(loaded), ctx: loaded.ctx };
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({
					removed: "done",
					made: "done",
					after: ["cfg", "inner", "ctx"],
					ctx: 1
				});
			});

			it("completes a partial definition made through a stand-in for a member of the unloaded node", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, options);
					const cfg = api.holder.deep.cfg;
					const first = outcome(() => Object.defineProperty(cfg, "plain", { enumerable: false }));
					const second = outcome(() => Object.defineProperty(cfg, "plain", { value: 3 }));
					const loadedDeep = await api.holder.deep;
					const cfgLoaded = loadedDeep.cfg;
					const member = Object.getOwnPropertyDescriptor(cfgLoaded, "plain");
					reports[mode] = {
						first,
						second,
						member: member && {
							value: member.value,
							writable: member.writable,
							enumerable: member.enumerable,
							configurable: member.configurable
						}
					};
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({
					first: "done",
					second: "done",
					member: { value: 3, writable: true, enumerable: false, configurable: true }
				});
			});
		});

		describe("a definition the host made, read through a module's own view", () => {
			const GRANT = { permissions: { rules: [{ caller: "writer.**", target: "holder.**:write", effect: "allow" }] } };

			it("answers a module's own definition and write before the load, and lists them, through self", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, GRANT);
					await api.slothlet.api.add("writer", path.join(FIXTURE, "writer"), { id: "writer" });
					const made = await api.writer.defs.defineDeep("alpha", { value: 5, writable: true, enumerable: true, configurable: true });
					const read = await api.writer.defs.readDeep("alpha");
					const listed = await api.writer.defs.keysDeep();
					const loaded = await api.holder.deep;
					reports[mode] = { made, read, listed, after: loaded.alpha };
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({ made: "done", read: 5, listed: ["cfg", "ctx", "inner", "alpha"], after: 5 });
			});

			it("refuses a write a definition the reader did not make leaves read-only, as the loaded node does", async () => {
				const reports = {};
				for (const mode of ["eager", "lazy"]) {
					await load(mode, GRANT);
					await api.slothlet.api.add("writer", path.join(FIXTURE, "writer"), { id: "writer" });
					const made = outcome(() =>
						Object.defineProperty(api.holder.deep, "ro", { value: 5, writable: false, enumerable: true, configurable: true })
					);
					const wrote = await withSuppressedSlothletErrorOutput(async () => api.writer.defs.writeDeep("ro", 1));
					const loaded = await api.holder.deep;
					reports[mode] = { made, wrote, ro: loaded.ro };
					await api.slothlet.shutdown();
					api = null;
				}
				expect(reports.lazy).toEqual(reports.eager);
				expect(reports.eager).toMatchObject({ made: "done", wrote: "TypeError" });
				expect(reports.eager.ro).toBe(5);
			});
		});

		it("keeps the latest definition's attributes when the load failed and the node is rebuilt", async () => {
			const reports = {};
			let lazyFailed;
			for (const mode of ["eager", "lazy"]) {
				api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, diagnostics: true });
				await api.slothlet.api.add("broken", path.join(FIXTURE, "broken"), { id: "broken" });
				globalThis[BREAK] = mode === "lazy";
				const first = outcome(() =>
					Object.defineProperty(api.broken.deep, "f1", { value: 5, writable: true, enumerable: true, configurable: true })
				);
				const second = outcome(() => Object.defineProperty(api.broken.deep, "f1", { writable: false }));
				if (mode === "lazy") lazyFailed = await withSuppressedSlothletErrorOutput(() => settled(api.broken.deep));
				delete globalThis[BREAK];
				await api.slothlet.api.reload("broken");
				const loaded = await api.broken.deep;
				reports[mode] = { first, second, member: described(loaded, "f1") };
				await api.slothlet.shutdown();
				api = null;
			}
			// Plain JavaScript leaves the member with the second definition's `writable:false` over the first's
			// value; the rebuild keeps the latest definition, as the plain object's is.
			const twin = {};
			Object.defineProperty(twin, "f1", { value: 5, writable: true, enumerable: true, configurable: true });
			Object.defineProperty(twin, "f1", { writable: false });
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager).toMatchObject({ first: "done", second: "done", member: described(twin, "f1") });
			expect(lazyFailed).not.toBe("ok");
		});

		it("keeps the latest definition's attributes across a reload, the load never having failed", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const deep = api.holder.deep;
				const first = outcome(() => Object.defineProperty(deep, "f1", { value: 5, writable: true, enumerable: true, configurable: true }));
				const second = outcome(() => Object.defineProperty(deep, "f1", { writable: false }));
				await api.slothlet.api.reload("holder");
				const loaded = await api.holder.deep;
				reports[mode] = { first, second, member: described(loaded, "f1") };
				await api.slothlet.shutdown();
				api = null;
			}
			const twin = {};
			Object.defineProperty(twin, "f1", { value: 5, writable: true, enumerable: true, configurable: true });
			Object.defineProperty(twin, "f1", { writable: false });
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager).toMatchObject({ first: "done", second: "done", member: described(twin, "f1") });
		});

		it("keeps an attribute-only definition that hides the member across a reload", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const deep = api.holder.deep;
				const madeF2 = outcome(() => Object.defineProperty(deep, "f2", { value: 6, writable: true, enumerable: true, configurable: true }));
				const hidF2 = outcome(() => Object.defineProperty(deep, "f2", { enumerable: false }));
				await api.slothlet.api.reload("holder");
				const loaded = await api.holder.deep;
				reports[mode] = { madeF2, hidF2, f2: described(loaded, "f2"), listed: Object.keys(loaded) };
				await api.slothlet.shutdown();
				api = null;
			}
			// Plain JavaScript leaves the hidden member unlisted; the reload keeps the definition that hid it.
			const twin = {};
			Object.defineProperty(twin, "f2", { value: 6, writable: true, enumerable: true, configurable: true });
			Object.defineProperty(twin, "f2", { enumerable: false });
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager).toMatchObject({
				madeF2: "done",
				hidF2: "done",
				f2: { value: 6, writable: true, enumerable: false, configurable: true, get: false, set: false }
			});
			expect(reports.eager.listed).not.toContain("f2");
		});

		it("keeps an attribute-only definition of a member the module provides across a reload by path and a full reload", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const deep = await api.holder.deep;
				const made = outcome(() => Object.defineProperty(deep, "cfg", { writable: false }));
				await api.slothlet.api.reload("holder");
				const reloaded = await api.holder.deep;
				const wrote = outcome(() => {
					reloaded.cfg = 3;
				});
				await api.slothlet.api.reload();
				const again = await api.holder.deep;
				reports[mode] = { made, after: described(reloaded, "cfg"), wrote, afterFull: described(again, "cfg") };
				await api.slothlet.shutdown();
				api = null;
			}
			// Plain JavaScript leaves the member read-only once a definition made it so: the reload keeps the
			// definition across a reload by path and a full one, and the write it refuses changes nothing
			// (#1256 round 7).
			const twin = { cfg: 1 };
			Object.defineProperty(twin, "cfg", { writable: false });

			// The member's value is the node it fronts, and each instance's node carries members of its own
			// no two share, so the comparison takes the descriptor's fields, which is what the row holds
			// (#1256 round 7).
			const fields = (report) => ({
				made: report.made,
				wrote: report.wrote,
				after: {
					writable: report.after.writable,
					enumerable: report.after.enumerable,
					configurable: report.after.configurable,
					get: report.after.get,
					set: report.after.set
				},
				afterFull: {
					writable: report.afterFull.writable,
					enumerable: report.afterFull.enumerable,
					configurable: report.afterFull.configurable,
					get: report.afterFull.get,
					set: report.afterFull.set
				}
			});
			expect(fields(reports.lazy)).toEqual(fields(reports.eager));
			expect(reports.eager).toMatchObject({ made: "done", wrote: "TypeError" });
			expect(reports.eager.after.writable).toBe(false);
			expect(reports.eager.after.enumerable).toBe(true);
			expect(reports.eager.after.configurable).toBe(true);
			expect(reports.eager.afterFull.writable).toBe(false);
			expect(reports.eager.afterFull.enumerable).toBe(true);
			expect(reports.eager.afterFull.configurable).toBe(true);
			expect(described(twin, "cfg").writable).toBe(false);
		});

		it("lists kept writes and definitions in the order they were made across a reload by path", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const deep = api.holder.deep;
				deep.w1 = 1;
				Object.defineProperty(deep, "d1", { value: 2, writable: true, enumerable: true, configurable: true });
				deep.w2 = 3;
				const before = Object.keys(deep);
				await api.slothlet.api.reload("holder");
				const loaded = await api.holder.deep;
				reports[mode] = { before, listed: Object.keys(loaded) };
				await api.slothlet.shutdown();
				api = null;
			}
			// The rebuild lists the kept members interleaved, in the order they were made, as eager's reused
			// node already lists them — not the writes first (#1256 round 7).
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager.before).toEqual(["cfg", "ctx", "inner", "w1", "d1", "w2"]);
			expect(reports.eager.listed).toEqual(["cfg", "ctx", "inner", "w1", "d1", "w2"]);
		});

		it("lists kept writes and definitions in the order they were made when the load failed and the node is rebuilt", async () => {
			const reports = {};
			const tail = (list) => list.filter((key) => key === "w1" || key === "d1" || key === "w2");
			for (const mode of ["eager", "lazy"]) {
				api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, diagnostics: true });
				await api.slothlet.api.add("broken", path.join(FIXTURE, "broken"), { id: "broken" });
				globalThis[BREAK] = mode === "lazy";
				const deep = api.broken.deep;
				deep.w1 = 1;
				Object.defineProperty(deep, "d1", { value: 2, writable: true, enumerable: true, configurable: true });
				deep.w2 = 3;
				if (mode === "lazy") await withSuppressedSlothletErrorOutput(() => settled(api.broken.deep));
				delete globalThis[BREAK];
				await api.slothlet.api.reload("broken");
				const loaded = await api.broken.deep;
				reports[mode] = { listed: Object.keys(loaded) };
				await api.slothlet.shutdown();
				api = null;
			}
			expect(reports.lazy).toEqual(reports.eager);
			expect(tail(reports.eager.listed)).toEqual(["w1", "d1", "w2"]);
		});

		it("lists writes and read-only definitions in the order they were made across a reload by path and a full reload", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const deep = api.holder.deep;
				deep.u = 1;
				Object.defineProperty(deep, "ro", { value: 2, writable: false, enumerable: true, configurable: true });
				Object.defineProperty(deep, "ro2", { value: 3, writable: false, enumerable: true, configurable: true });
				const before = Object.keys(deep);
				await api.slothlet.api.reload("holder");
				const mid = Object.keys(await api.holder.deep);
				await api.slothlet.api.reload();
				const listed = Object.keys(await api.holder.deep);
				reports[mode] = { before, mid, listed };
				await api.slothlet.shutdown();
				api = null;
			}
			// The kept members list in the order they were made, across a reload by path and a full one, as a
			// plain object lists them (#1256 round 7).
			const twin = {};
			twin.u = 1;
			Object.defineProperty(twin, "ro", { value: 2, writable: false, enumerable: true, configurable: true });
			Object.defineProperty(twin, "ro2", { value: 3, writable: false, enumerable: true, configurable: true });
			const tail = (list) => list.filter((key) => key === "u" || key === "ro" || key === "ro2");
			expect(reports.lazy).toEqual(reports.eager);
			expect(tail(reports.eager.before)).toEqual(Object.keys(twin));
			expect(tail(reports.eager.mid)).toEqual(Object.keys(twin));
			expect(tail(reports.eager.listed)).toEqual(Object.keys(twin));
		});

		it("answers a member made through a stand-in for a member of an unloaded node, and lists it", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const inner = api.holder.deep.inner;
				const defined = outcome(() =>
					Object.defineProperty(inner, "leaf", { value: 1, writable: true, enumerable: true, configurable: true })
				);
				const wrote = outcome(() => {
					inner.leaf = 2;
				});
				const read = inner.leaf;
				const before = Object.keys(inner);
				const loaded = await api.holder.deep;
				const loadedInner = loaded.inner;
				reports[mode] = { defined, wrote, read, before, listed: Object.keys(loadedInner), leaf: loadedInner.leaf };
				await api.slothlet.shutdown();
				api = null;
			}
			// A member made through a stand-in for a member of an unloaded node is theirs: it answers and lists
			// as the plain object they made, before the load as after it (#1256 round 7).
			const twin = {};
			Object.defineProperty(twin, "leaf", { value: 1, writable: true, enumerable: true, configurable: true });
			twin.leaf = 2;
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager).toMatchObject({
				defined: "done",
				wrote: "done",
				read: 2,
				before: Object.keys(twin),
				listed: Object.keys(twin),
				leaf: 2
			});
		});

		it("runs an accessor's setter before the load and keeps the accessor, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const deep = api.holder.deep;
				const made = outcome(() =>
					Object.defineProperty(deep, "acc", {
						get() {
							return this._v;
						},
						set(value) {
							this._v = value;
						},
						configurable: true,
						enumerable: true
					})
				);
				const wrote = outcome(() => {
					deep.acc = 5;
				});
				const read = deep.acc;
				const side = deep._v;
				const before = described(deep, "acc");
				const loaded = await deep;
				reports[mode] = {
					made,
					wrote,
					read,
					side,
					before,
					after: described(loaded, "acc"),
					afterSide: loaded._v,
					afterRead: loaded.acc,
					listed: Object.keys(loaded)
				};
				await api.slothlet.shutdown();
				api = null;
			}
			// Plain JavaScript keeps the member the accessor a write through it ran the setter of, and the
			// setter's own member is there: the shadow answers the same before the load, and the load replays
			// the write the same way (#1256 round 7).
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager).toMatchObject({
				made: "done",
				wrote: "done",
				read: 5,
				side: 5,
				// An accessor's descriptor has no `writable`, as on a plain object: the helper reports the fields
				// the descriptor carries (#1256 round 7).
				before: { value: undefined, enumerable: true, configurable: true, get: true, set: true },
				after: { value: undefined, enumerable: true, configurable: true, get: true, set: true },
				afterSide: 5,
				afterRead: 5
			});
		});

		it("changes nothing a write the reloaded member refuses would, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const deep = await api.holder.deep;
				const made = outcome(() => Object.defineProperty(deep, "ro", { value: 1, writable: false, configurable: true }));
				await api.slothlet.api.reload("holder");
				const reloaded = await api.holder.deep;
				const wrote = outcome(() => {
					reloaded.ro = 3;
				});
				const read = reloaded.ro;
				const describedNow = described(reloaded, "ro");
				await api.slothlet.api.reload("holder");
				const again = await api.holder.deep;
				reports[mode] = { made, wrote, read, describedNow, after: described(again, "ro") };
				await api.slothlet.shutdown();
				api = null;
			}
			// A write the member fixed against change refuses, and leaves the member as it was: the kept
			// descriptor carries what the definition made, not what the refused write would have (#1256 round 7).
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager).toMatchObject({
				made: "done",
				wrote: "TypeError",
				read: 1,
				describedNow: { value: 1, writable: false, configurable: true, get: false, set: false },
				after: { value: 1, writable: false, configurable: true, get: false, set: false }
			});
		});

		it("lists writes and definitions in the order they were made, before the load and after it", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const deep = api.holder.deep;
				const w1 = outcome(() => {
					deep.w1 = 1;
				});
				const d1 = outcome(() => Object.defineProperty(deep, "d1", { value: 2, writable: true, enumerable: true, configurable: true }));
				const w2 = outcome(() => {
					deep.w2 = 3;
				});
				const before = Object.keys(deep);
				const loaded = await deep;
				reports[mode] = { w1, d1, w2, before, listed: Object.keys(loaded), w1v: loaded.w1, d1v: loaded.d1, w2v: loaded.w2 };
				await api.slothlet.shutdown();
				api = null;
			}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager).toMatchObject({ w1: "done", d1: "done", w2: "done", w1v: 1, d1v: 2, w2v: 3 });
			expect(reports.eager.listed).toEqual(["cfg", "ctx", "inner", "w1", "d1", "w2"]);
		});

		it("lists symbols and strings mixed, in the order they were made within each kind", async () => {
			const reports = {};
			const SYM_A = Symbol("a");
			const SYM_B = Symbol("b");
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const deep = api.holder.deep;
				const first = outcome(() => {
					deep[SYM_A] = 1;
				});
				const middle = outcome(() =>
					Object.defineProperty(deep, "str", { value: 2, writable: true, enumerable: true, configurable: true })
				);
				const last = outcome(() => {
					deep[SYM_B] = 3;
				});
				// The unloaded stand-in lists the function's own `length` and `name` first, as a function does
				// (#1230) — the loaded node does not carry them. The members' order is what this row answers,
				// so the listing is taken without them.
				const listed = Reflect.ownKeys(deep)
					.map(String)
					.filter((key) => key !== "length" && key !== "name");
				const loaded = await deep;
				reports[mode] = {
					first,
					middle,
					last,
					listed,
					after: Reflect.ownKeys(loaded).map(String),
					strv: loaded.str,
					av: loaded[SYM_A],
					bv: loaded[SYM_B]
				};
				await api.slothlet.shutdown();
				api = null;
			}
			// A string and a symbol the same reader made keep the order they were made in within their own
			// kind — the loaded node lists a plain object's names before its symbols (#1256 round 7).
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager).toMatchObject({ first: "done", middle: "done", last: "done", strv: 2, av: 1, bv: 3 });
			expect(reports.eager.listed).toEqual(["cfg", "ctx", "inner", "str", "Symbol(a)", "Symbol(b)"]);
			expect(reports.eager.after).toEqual(["cfg", "ctx", "inner", "str", "Symbol(a)", "Symbol(b)"]);
		});

		it("hands a defined object out as itself before the load and after it", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const deep = api.holder.deep;
				const made = { marker: 1 };
				const defined = outcome(() =>
					Object.defineProperty(deep, "obj", { value: made, writable: true, enumerable: true, configurable: true })
				);
				const before = deep.obj;
				before.extra = 2;
				const loaded = await deep;
				reports[mode] = { defined, sameBefore: before.extra, after: loaded.obj.extra, throughMade: made.extra };
				await api.slothlet.shutdown();
				api = null;
			}
			// The object the definition holds is the member's, before the load as after it: a change made
			// through the pre-load read is there once the node has loaded, as on the plain object (#1256
			// round 7).
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager).toMatchObject({ defined: "done", sameBefore: 2, after: 2, throughMade: 2 });
		});

		it("closes an unloaded node that holds a queue, as eager mode does", async () => {
			const reports = {};
			for (const mode of ["eager", "lazy"]) {
				await load(mode);
				const deep = api.holder.deep;
				const defined = outcome(() => Object.defineProperty(deep, "z", { value: 7, writable: true, enumerable: true, configurable: true }));
				const sealed = outcome(() => Object.seal(deep));
				const has = "z" in deep;
				const read = deep.z;
				const listed = Object.keys(deep);
				const refused = outcome(() => {
					deep.w9 = 1;
				});
				const loaded = await deep;
				reports[mode] = {
					defined,
					sealed,
					has,
					read,
					listed,
					refused,
					sealedAfter: Object.isSealed(loaded),
					after: described(loaded, "z"),
					afterListed: Object.keys(loaded)
				};
				await api.slothlet.shutdown();
				api = null;
			}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.eager).toMatchObject({ defined: "done", sealed: "done", has: true, read: 7, refused: "TypeError", sealedAfter: true });
			expect(reports.eager.listed).toEqual(["cfg", "ctx", "inner", "z"]);
			expect(reports.eager.afterListed).toEqual(["cfg", "ctx", "inner", "z"]);
		});
	}
);
