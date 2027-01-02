/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-structure-close-kept.test.vitest.mjs
 *	@Date: 2026-12-20T16:53:49-08:00 (1797814429)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:32-08:00 (1798825592)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The write rules a loaded node applies reach a change a module makes through a reference it kept from
 * before the node loaded: a module a rule denies closing the node, or defining a non-configurable member on it, is
 * refused with `PERMISSION_DENIED` — the answer a direct close gives — not with the structure refusal, and the
 * descriptor the definition names is not read before the caller is checked.
 * @module tests/vitests/suites/permissions/permissions-structure-close-kept
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothletInstance from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_1464_kept_close");
const RUNTIMES = ["async", "live"];
const CALLERS = resolve("api_tests/api_test_structure_close_option/api");
const DENIED = (target) => ({ rules: [{ caller: "leaves.closer.**", target, effect: "deny" }] });
const DENY = { rules: [{ caller: "closer.**", target: "vault.**", effect: "deny" }] };

/**
 * Create an instance with `permissions.provenance` pinned off (#597, #682): this file's own code runs in the host, and
 * under vitest vite transforms it, so it cannot be verified as the host's own source and provenance would refuse it.
 * @param {object} config - The instance's configuration.
 * @returns {Promise<object>} The api.
 */
const slothlet = (config) =>
	slothletInstance(config?.permissions ? { ...config, permissions: { caller: { provenance: false }, ...config.permissions } } : config);

describe.each(RUNTIMES)("a denied module closes a node through a kept reference (lazy, $runtime)", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	it.each([
		["Object.freeze", "freeze"],
		["Object.seal", "seal"],
		["Object.preventExtensions", "preventExtensions"]
	])("%s of the kept folder is PERMISSION_DENIED, as a direct close is", async (_name, kind) => {
		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true, permissions: DENY });
		await api.closer.keepTarget("folder");
		await api.vault;
		expect(await api.closer.closeKept(kind)).toBe("PERMISSION_DENIED");
		expect(await api.closer.closeDirect(kind, "folder")).toBe("PERMISSION_DENIED");
		expect(Object.isExtensible(api.vault)).toBe(true);
	});

	it.each([
		["with configurable named false", { value: 5, writable: true, enumerable: true, configurable: false }],
		["with configurable left out", { value: 5, writable: true, enumerable: true }]
	])("a non-configurable definition on the kept folder is PERMISSION_DENIED %s", async (_name, descriptor) => {
		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true, permissions: DENY });
		await api.closer.keepTarget("folder");
		await api.vault;
		expect(await api.closer.defineKept(descriptor)).toBe("PERMISSION_DENIED");
		expect("fixed" in api.vault).toBe(false);
	});
});

describe.each(["eager", "lazy"].flatMap((mode) => RUNTIMES.map((runtime) => ({ mode, runtime }))))(
	"a module denied a node is refused its closing by that rule ($mode, $runtime)",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/** An instance where the closing module is denied one path, with every node the rows name loaded. */
		const load = async (target) => {
			api = await slothlet({ base: CALLERS, mode, runtime, silent: true, permissions: DENIED(target) });
			await api.leaves.closer.keep("math");
			await api.ns.one;
		};
		const CLOSINGS = [
			["Object.freeze", (closer, path) => closer.close(path, "freeze")],
			["Object.preventExtensions", (closer, path) => closer.close(path, "preventExtensions")],
			["a fixed definition", (closer, path) => closer.define(path, "fixed", { value: 1 })]
		];

		describe.each(["al", "a2", "ns"])("an alias of an alias of a folder, with %s denied", (denied) => {
			it.each(CLOSINGS)("%s on it is PERMISSION_DENIED", async (_name, closing) => {
				await load(denied);
				api.al = api.ns;
				api.a2 = api.al;
				expect(await closing(api.leaves.closer, "a2")).toBe("PERMISSION_DENIED");
				expect(Object.isExtensible(api.ns)).toBe(true);
			});
		});

		it.each(CLOSINGS)("%s through a full run's view of a denied folder is PERMISSION_DENIED", async (_name, closing) => {
			await load("ns");
			const seen = await api.slothlet.context.scope({
				context: {},
				isolation: "full",
				self: true,
				fn: async (view) => {
					await view.ns.one;
					return closing(view.leaves.closer, "ns");
				}
			});
			expect(seen).toBe("PERMISSION_DENIED");
		});

		it.each(CLOSINGS)(
			"%s through a full run's view of an alias with the middle one denied is PERMISSION_DENIED",
			async (_name, closing) => {
				await load("al");
				api.al = api.ns;
				api.a2 = api.al;
				const seen = await api.slothlet.context.scope({
					context: {},
					isolation: "full",
					self: true,
					fn: async (view) => closing(view.leaves.closer, "a2")
				});
				expect(seen).toBe("PERMISSION_DENIED");
			}
		);
	}
);

describe.each(RUNTIMES)("a denied module closes a folder it kept before the folder loaded (lazy, $runtime)", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
	});

	it.each(["freeze", "seal", "preventExtensions"])("Object.%s is PERMISSION_DENIED, not the structure refusal", async (kind) => {
		api = await slothlet({ base: FIXTURE, mode: "lazy", runtime, silent: true, permissions: DENY });
		await api.closer.keepTarget("folder");
		expect(await api.closer.closeKept(kind)).toBe("PERMISSION_DENIED");
	});
});

/** The flows a definition inside a run takes: a run with a self view handed to its body, and a full-isolation scope with one. */
const KEPT_FLOWS = [
	["a run", (api, fn) => api.slothlet.context.run.self({}, fn)],
	["a full run", (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn })]
];

/** Where the definition is made: the root of `self`, and the `ns` folder. */
const KEPT_PLACES = [
	["the root", ""],
	["a folder", "ns"]
];

/** The flows and places the rows write at. */
const KEPT_AT = KEPT_FLOWS.flatMap(([flowName, flow]) => KEPT_PLACES.map(([placeName, at]) => [flowName, placeName, flow, at]));

describe.each(["eager", "lazy"].flatMap((mode) => RUNTIMES.map((runtime) => ({ mode, runtime }))))(
	"a definition that leaves `configurable` out is judged by what it is made on, option off ($mode, $runtime)",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/**
		 * An instance with the caller fixture's nodes loaded, with a rule denying the closer everywhere when one is asked for.
		 * @param {boolean} [denied] - Whether a rule denies the closer every target.
		 * @returns {Promise<void>}
		 */
		const load = async (denied) => {
			const permissions = denied
				? {
						caller: { provenance: false },
						mode: "on",
						policy: "allow",
						rules: [{ caller: "leaves.closer.**", target: "**", effect: "deny" }]
					}
				: undefined;
			api = await slothlet({ base: CALLERS, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
			await api.ns.one;
		};

		/**
		 * The member at the place, on the view a flow reads through.
		 * @param {object} view - The view.
		 * @param {string} at - The place's path (the empty path is the view itself).
		 * @returns {object} The node.
		 */
		const atPlace = (view, at) => (at === "" ? view : view.ns);

		it.each(KEPT_AT)(
			"a member that stands on the instance is kept and stays configurable (%s, %s)",
			async (_flowName, _placeName, flow, at) => {
				await load();
				const stands = at === "" ? "ns" : "one";
				const answer = await flow(api, async (view) => {
					const node = atPlace(view, at);
					const defined = await api.leaves.closer.define(at, stands, { value: 5, writable: true, enumerable: true });
					return { defined, held: Object.getOwnPropertyDescriptor(node, stands) };
				});
				expect(answer.defined).toBe("ok");
				expect(answer.held?.configurable).toBe(true);
				const stood = at === "" ? api : api.ns;
				const stoodHeld = Object.getOwnPropertyDescriptor(stood, stands);
				expect(stoodHeld).toBeDefined();
				expect(stoodHeld.configurable).toBe(true);
			}
		);

		it.each(KEPT_AT)("a member this run made is kept and stays configurable (%s, %s)", async (_flowName, _placeName, flow, at) => {
			await load();
			const answer = await flow(api, async (view) => {
				const node = atPlace(view, at);
				node.made = 1;
				const defined = await api.leaves.closer.define(at, "made", { value: 5, writable: true, enumerable: true });
				return { defined, held: Object.getOwnPropertyDescriptor(node, "made") };
			});
			expect(answer.defined).toBe("ok");
			expect(answer.held?.configurable).toBe(true);
		});

		it.each(KEPT_AT)(
			"a member an outer run made, defined in the inner run, is kept and stays configurable (%s, %s)",
			async (_flowName, _placeName, flow, at) => {
				await load();
				const answer = await flow(api, async (view) => {
					const outerNode = atPlace(view, at);
					outerNode.outer = 1;
					const inner = await api.slothlet.context.run.self({}, async (innerView) => {
						const innerNode = atPlace(innerView, at);
						const defined = await api.leaves.closer.define(at, "outer", { value: 5, writable: true, enumerable: true });
						return { defined, held: Object.getOwnPropertyDescriptor(innerNode, "outer") };
					});
					return { inner, outerHeld: Object.getOwnPropertyDescriptor(outerNode, "outer") };
				});
				expect(answer.inner.defined).toBe("ok");
				expect(answer.inner.held?.configurable).toBe(true);
				expect(answer.outerHeld?.configurable).toBe(true);
			}
		);

		it.each(KEPT_AT)(
			"a new member is API_STRUCTURE_CLOSE_REFUSED and nothing is left in the run (%s, %s)",
			async (_flowName, _placeName, flow, at) => {
				await load();
				const answer = await flow(api, async (view) => {
					const node = atPlace(view, at);
					const defined = await api.leaves.closer.define(at, "brand", { value: 5, writable: true, enumerable: true });
					return { defined, held: Object.getOwnPropertyDescriptor(node, "brand") };
				});
				expect(answer.defined).toBe("API_STRUCTURE_CLOSE_REFUSED");
				expect(answer.held).toBeUndefined();
			}
		);

		it.each(KEPT_AT)(
			"a new member a rule denies the closer is PERMISSION_DENIED and nothing is left in the run (%s, %s)",
			async (_flowName, _placeName, flow, at) => {
				await load(true);
				const answer = await flow(api, async (view) => {
					const node = atPlace(view, at);
					const defined = await api.leaves.closer.define(at, "brand", { value: 5, writable: true, enumerable: true });
					return { defined, held: Object.getOwnPropertyDescriptor(node, "brand") };
				});
				expect(answer.defined).toBe("PERMISSION_DENIED");
				expect(answer.held).toBeUndefined();
			}
		);
	}
);
