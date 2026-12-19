/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-folder-changes.test.vitest.mjs
 *	@Date: 2026-12-12T05:51:01-08:00 (1797083461)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T07:37:15-08:00 (1797089835)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Changes made to a lazy folder before it loads stand as they do on a loaded folder or a plain object.
 * A removal queued for the load is lost only by a write that lands on the node (#1335): one refused by ownership, by a
 * rule, by a closed node or by the `then` rule, or one a full-isolation run keeps in its own record, leaves it queued.
 * A member defined on the folder before it loads is kept over the file's member of the name, as an assigned one is
 * (#1256): a value, a getter and setter, a read-only value, and a definition made after a removal or before one.
 *
 * @description
 * Every row runs on eager mode and on lazy mode, on both runtimes, and the lazy result is compared with the eager one.
 *
 * ```
 * base/ns/{alpha,beta}.mjs   ns.alpha = 1, ns.b = 2   — the folder whose member is removed and written
 * base/th/x.mjs              th.then = 3, th.keep     — a folder holding a `then` that is data
 * base/w/{w,z}.mjs           w.write(), w.define()    — a module changing ns.alpha through self
 * writer/ops.mjs             assign(key, value)       — another module writing ns through self
 * ```
 *
 * @module tests/vitests/suites/lazy/lazy-folder-changes
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothletInstance from "@cldmv/slothlet";
import { withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_lazy_folder_changes");
const ORDER_FIXTURE = path.resolve("api_tests/api_test_lazy_folder_order");

/**
 * Create an instance with `permissions.provenance` pinned off: under vitest this file's code is transformed, so it
 * cannot be verified as the host's own source.
 * @param {object} config - The instance's configuration.
 * @returns {Promise<object>} The api.
 */
const slothlet = (config) =>
	slothletInstance(config?.permissions ? { ...config, permissions: { caller: { provenance: false }, ...config.permissions } } : config);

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
 * A descriptor as the tests compare it: accessor functions as the text of their type.
 * @param {PropertyDescriptor|undefined} descriptor - The descriptor.
 * @returns {object|undefined} The descriptor, comparable.
 */
function shown(descriptor) {
	if (descriptor === undefined) return undefined;
	const out = { ...descriptor };
	if ("get" in out) out.get = typeof out.get;
	if ("set" in out) out.set = typeof out.set;
	return out;
}

const MODES = ["eager", "lazy"];

describe.each([{ runtime: "async" }, { runtime: "live" }])("lazy folder changes before the load — $runtime", ({ runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Make an instance over a fixture base.
	 * @param {string} mode - `"eager"` or `"lazy"`.
	 * @param {object} [options] - More configuration.
	 * @param {string} [base] - The base folder.
	 * @returns {Promise<object>} The api.
	 */
	async function load(mode, options = {}, base = path.join(FIXTURE, "base")) {
		api = await slothlet({ base, mode, runtime, silent: true, diagnostics: true, ...options });
		return api;
	}

	/** Shut the current instance down. */
	async function release() {
		await api.slothlet.shutdown();
		api = null;
	}

	describe("a refused write leaves the queued removal (#1335)", () => {
		const base = [{ caller: "nobody.**", target: "nothing.**", effect: "deny" }];
		const rows = {
			"a module that does not own the folder": {
				options: { permissions: { rules: base } },
				mount: ["intruder"],
				member: "alpha",
				attempt: () => api.intruder.ops.assign("alpha", 1),
				code: "LOOSE_SET_NOT_OWNED"
			},
			"a rule that denies the write": {
				options: {
					permissions: {
						rules: [
							{ caller: "writer.**", target: "ns.**:write", effect: "allow" },
							{ caller: "writer.**", target: "ns.alpha:write", effect: "deny" }
						]
					}
				},
				mount: ["writer"],
				member: "alpha",
				attempt: () => api.writer.ops.assign("alpha", 1),
				code: "PERMISSION_DENIED"
			},
			"a callable then": {
				options: {},
				mount: [],
				member: "then",
				node: "th",
				attempt: () =>
					outcome(() => {
						api.th.then = () => {};
					}),
				code: "API_MEMBER_THEN_RESERVED"
			},
			"a module that does not own the folder defining the member": {
				options: { permissions: { rules: base } },
				mount: ["intruder"],
				member: "alpha",
				attempt: () => api.intruder.ops.define("alpha", 1),
				code: null
			}
		};

		for (const [name, row] of Object.entries(rows)) {
			it(`keeps the removal when ${name} refuses the write, as eager mode does`, async () => {
				const reports = {};
				for (const mode of MODES) {
					await load(mode, row.options);
					for (const id of row.mount) await api.slothlet.api.add(id, path.join(FIXTURE, "writer"), { id });
					const nodeName = row.node ?? "ns";
					expect(delete api[nodeName][row.member]).toBe(true);
					const made = await withSuppressedSlothletErrorOutput(async () => row.attempt());
					const node = await api[nodeName];
					reports[mode] = { made, has: row.member in node, keys: Object.keys(node).sort() };
					await release();
				}
				expect(reports.lazy).toEqual(reports.eager);
				if (row.code === null) expect(reports.lazy.made).not.toBe("done");
				else expect(reports.lazy.made).toBe(row.code);
				expect(reports.lazy.has).toBe(false);
			});
		}

		it("still lets a write that lands replace the removal, listing the member after the others", async () => {
			const reports = {};
			for (const mode of MODES) {
				await load(mode);
				delete api.ns.alpha;
				api.ns.alpha = 5;
				const ns = await api.ns;
				reports[mode] = { alpha: ns.alpha, keys: Object.keys(ns) };
				await release();
			}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.lazy.alpha).toBe(5);
		});
	});

	describe("a write in a full-isolation run leaves the host's removal (#1335)", () => {
		for (const how of ["none", "write", "define", "view", "api"]) {
			it(`keeps ns.alpha removed after a run that changes it: ${how}`, async () => {
				const reports = {};
				for (const mode of MODES) {
					await load(mode);
					await api.w.z;
					await api.w.w;
					const removed = delete api.ns.alpha;
					await api.slothlet.context.scope({
						context: {},
						isolation: "full",
						self: how === "view",
						fn: async (view) => {
							if (how === "view") view.ns.alpha = 9;
							else if (how === "api") api.ns.alpha = 9;
							else if (how !== "none") await api.w[how]();
						}
					});
					const ns = await api.ns;
					reports[mode] = { removed, has: "alpha" in ns, alpha: ns.alpha, keys: Object.keys(ns).sort() };
					await release();
				}
				expect(reports.lazy).toEqual(reports.eager);
				// Through the instance's own api the host's write reaches the instance, as a plain write does.
				expect(reports.lazy).toEqual(
					how === "api"
						? { removed: true, has: true, alpha: 9, keys: ["alpha", "beta"] }
						: { removed: true, has: false, alpha: undefined, keys: ["beta"] }
				);
			});
		}
	});

	describe("a member defined before the load stands after it (#1256)", () => {
		const shapes = {
			value: { descriptor: { value: 5, enumerable: true, configurable: true, writable: true }, read: 5 },
			"getter and setter": {
				descriptor: () => {
					const store = { value: 7 };
					return {
						store,
						get() {
							return store.value;
						},
						set(next) {
							store.value = next;
						},
						enumerable: true,
						configurable: true
					};
				},
				read: 7
			},
			"a read-only value": { descriptor: { value: 5, enumerable: true, configurable: true, writable: false }, read: 5 }
		};

		/**
		 * Define a shape on `ns.alpha` before it loads, then report what reads, lists and describes after the load.
		 * @param {string} mode - The mode.
		 * @param {string} shape - The shape's name.
		 * @returns {Promise<object>} The report.
		 */
		async function defined(mode, shape) {
			await load(mode, {}, ORDER_FIXTURE);
			const made = typeof shapes[shape].descriptor === "function" ? shapes[shape].descriptor() : { ...shapes[shape].descriptor };
			const { store, ...descriptor } = made;
			Object.defineProperty(api.ns, "alpha", descriptor);
			const ns = await api.ns;
			const report = {
				read: ns.alpha,
				keys: Object.keys(ns),
				ownKeys: Reflect.ownKeys(ns).map(String),
				descriptor: shown(Object.getOwnPropertyDescriptor(ns, "alpha")),
				written: outcome(() => {
					ns.alpha = 8;
				}),
				after: ns.alpha,
				stored: store?.value
			};
			await release();
			return report;
		}

		for (const shape of Object.keys(shapes)) {
			it(`reads, lists and describes ${shape} as eager mode does`, async () => {
				const eager = await defined("eager", shape);
				const lazy = await defined("lazy", shape);
				expect(lazy).toEqual(eager);
				expect(lazy.read).toBe(shapes[shape].read);
				expect(lazy.keys).toContain("alpha");
			});
		}

		it("keeps a read-only value read-only", async () => {
			const report = await defined("lazy", "a read-only value");
			expect(report.descriptor).toEqual({ value: 5, writable: false, enumerable: true, configurable: true });
			expect(report.written).toBe("TypeError");
			expect(report.after).toBe(5);
		});

		it("runs the setter and the getter of a defined accessor", async () => {
			const report = await defined("lazy", "getter and setter");
			expect(report.written).toBe("done");
			expect(report.stored).toBe(8);
			expect(report.after).toBe(8);
			expect(report.descriptor).toMatchObject({ get: "function", set: "function", enumerable: true, configurable: true });
		});

		it("keeps the definition through a reload as it keeps an assignment", async () => {
			const reports = {};
			for (const mode of MODES) {
				for (const how of ["assign", "define"]) {
					await load(mode, {}, ORDER_FIXTURE);
					if (how === "assign") api.ns.alpha = 5;
					else Object.defineProperty(api.ns, "alpha", { value: 5, enumerable: true, configurable: true, writable: true });
					await api.slothlet.api.reload();
					const ns = await api.ns;
					reports[`${mode}.${how}`] = { alpha: ns.alpha, keys: Object.keys(ns) };
					await release();
				}
			}
			expect(reports["eager.define"]).toEqual(reports["eager.assign"]);
			expect(reports["lazy.assign"]).toEqual(reports["eager.assign"]);
			expect(reports["lazy.define"]).toEqual(reports["eager.define"]);
			expect(reports["lazy.define"].alpha).toBe(5);
		});
	});

	describe("a definition and a removal made before the load", () => {
		it("a definition followed by a removal leaves the member removed", async () => {
			const reports = {};
			for (const mode of MODES) {
				await load(mode, {}, ORDER_FIXTURE);
				Object.defineProperty(api.ns, "alpha", { value: 5, enumerable: true, configurable: true, writable: true });
				delete api.ns.alpha;
				const ns = await api.ns;
				reports[mode] = { has: "alpha" in ns, keys: Object.keys(ns) };
				await release();
			}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.lazy.has).toBe(false);
		});

		it("a removal followed by a definition leaves the defined member, listed as eager mode lists it", async () => {
			const reports = {};
			for (const mode of MODES) {
				await load(mode, {}, ORDER_FIXTURE);
				delete api.ns.alpha;
				Object.defineProperty(api.ns, "alpha", { value: 5, enumerable: true, configurable: true, writable: true });
				const ns = await api.ns;
				reports[mode] = { alpha: ns.alpha, keys: Object.keys(ns) };
				await release();
			}
			expect(reports.lazy).toEqual(reports.eager);
			expect(reports.lazy.alpha).toBe(5);
		});
	});
});
