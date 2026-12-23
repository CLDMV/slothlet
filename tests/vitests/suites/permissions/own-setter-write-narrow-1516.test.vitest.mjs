/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/own-setter-write-narrow-1516.test.vitest.mjs
 *	@Date: 2026-12-21T15:37:58-08:00 (1797896278)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T16:07:15-08:00 (1797898035)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The write a setter the host is writing makes is the host's only on the setter's own node, in the setter's
 * own synchronous run, in its own instance (#1516).
 *
 * @description
 * Fixture `data.data.mjs` (written at run time) holds an object `obj` with a data member `store` and setters that write
 * its own node, a module mounted beneath it (one level and two), a function of the same module, a getter of another
 * module that writes, a built-in another module handed over, the framework's own keys, and a member after an `await`.
 * The host writes each, on the plain api and in a `run.self` it opened (also nested), under no rule, a deny on every data
 * write and a deny on the data module's own callers. As in plain JS, what a setter does on its own node changes the node;
 * everything else it does is judged as it is without the host writing it: a node another module owns, a call into the
 * module's own functions and what another module's code does stay refused where a rule refuses that code, and the
 * framework's own keys are refused. A second instance's rules are held when a setter of the first writes into it.
 * @module tests/vitests/suites/permissions/own-setter-write-narrow-1516
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "own-setter-write-narrow-1516");
const BASE = path.join(ROOT, "api");
const DATA = path.join(ROOT, "data");
const GUEST = path.join(ROOT, "guest");
const PLUG = path.join(ROOT, "plug");
const CFG = path.join(ROOT, "cfg");

const OK = "ok";
const REFUSED = new Set(["PERMISSION_DENIED", "LOOSE_SET_NOT_OWNED"]);

const DATA_MJS = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"",
	"let PENDING = null;",
	"",
	"export const obj = {",
	"\tstore: 1,",
	"\tset own(value) {",
	"\t\tthis.store = value;",
	"\t},",
	"\tset deep(value) {",
	"\t\tthis.plug.val = value;",
	"\t},",
	"\tset deeper(value) {",
	"\t\tthis.plug.nest.val = value;",
	"\t},",
	"\tset viaCall(value) {",
	"\t\tself.data.writeStore(value);",
	"\t},",
	"\tset viaGuest(_value) {",
	"\t\tself.guest.probe.read;",
	"\t},",
	"\tset viaTool(value) {",
	"\t\tconst assign = self.guest.tool();",
	"\t\tassign(this, { store: value });",
	"\t},",
	"\tset internal(value) {",
	"\t\tthis.____slothletInternal = value;",
	"\t},",
	"\tset after(value) {",
	"\t\tPENDING = Promise.resolve().then(() => {",
	"\t\t\ttry {",
	"\t\t\t\tthis.store = value;",
	'\t\t\t\treturn "ok";',
	"\t\t\t} catch (error) {",
	"\t\t\t\treturn error?.code ?? error?.message;",
	"\t\t\t}",
	"\t\t});",
	"\t}",
	"};",
	"",
	"export function writeStore(value) {",
	"\tself.data.obj.store = value;",
	"}",
	"",
	"export function pending() {",
	"\treturn PENDING;",
	"}",
	""
].join("\n");

const GUEST_MJS = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"",
	"export function tool() {",
	"\treturn Object.assign.bind(Object);",
	"}",
	"",
	"export const probe = {",
	"\tget read() {",
	"\t\tself.data.writeStore(42);",
	"\t\treturn 1;",
	"\t}",
	"};",
	""
].join("\n");

const PLUG_MJS = ["export const val = 0;", "", "export const nest = { val: 0 };", ""].join("\n");

const CFG_MJS = [
	'import { self } from "@cldmv/slothlet/runtime";',
	"",
	"export const obj = {",
	"\tstore: 1,",
	"\tset own(value) {",
	"\t\tthis.store = value;",
	"\t},",
	"\tset viaB(value) {",
	"\t\tglobalThis.__narrow1516B.cfg.writeStore(value);",
	"\t}",
	"};",
	"",
	"export function writeStore(value) {",
	"\tself.cfg.obj.store = value;",
	"}",
	""
].join("\n");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of [BASE, DATA, GUEST, PLUG, CFG]) mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(BASE, "math.mjs"), "export function add(a, b) {\n\treturn a + b;\n}\n");
	writeFileSync(path.join(DATA, "data.mjs"), DATA_MJS);
	writeFileSync(path.join(GUEST, "guest.mjs"), GUEST_MJS);
	writeFileSync(path.join(PLUG, "plug.mjs"), PLUG_MJS);
	writeFileSync(path.join(CFG, "cfg.mjs"), CFG_MJS);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const NO_RULES = ["no rule", []];
const DENY_ALL = ["a deny on every data write", [{ caller: "**", target: "data.**:write", effect: "deny" }]];
const DENY_OWN = ["a deny on the data module's callers", [{ caller: "data.**", target: "data.**:write", effect: "deny" }]];

/**
 * Run a write and answer the code it ended with.
 * @param {function(): void} write - The write.
 * @returns {string} "ok" or the error's code.
 */
function codeOf(write) {
	try {
		write();
		return OK;
	} catch (error) {
		return error?.code ?? error?.message;
	}
}

describe.each([
	["async", "eager", "precise"],
	["async", "lazy", "precise"],
	["live", "eager", "precise"],
	["live", "lazy", "precise"],
	["async", "eager", "fast"],
	["async", "lazy", "fast"],
	["live", "eager", "fast"],
	["live", "lazy", "fast"]
])("a setter the host writes (#1516) — %s / %s / %s", (runtime, mode, attribution) => {
	let api;
	let second;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		await second?.slothlet.shutdown();
		api = null;
		second = null;
		delete globalThis.__narrow1516B;
	});

	/**
	 * Make an instance under rules, with the data, guest and plug modules mounted and loaded.
	 * @param {Array<object>} rules - The rules.
	 * @returns {Promise<object>} The api.
	 */
	async function make(rules) {
		api = await slothlet({
			base: BASE,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules, caller: { attribution } }
		});
		await api.slothlet.api.add("data", DATA);
		await api.slothlet.api.add("guest", GUEST);
		await api.slothlet.api.add("data.obj.plug", PLUG);
		await api.data.obj;
		await api.data.writeStore;
		await api.data.pending;
		await api.guest.tool;
		await api.guest.probe;
		await api.data.obj.plug.val;
		return api;
	}

	/** The places the host makes a write from: the plain api, a run.self it opened, one nested in it. */
	const PLACES = [
		["on the plain api", (write) => write(api)],
		["in a run.self the host opened", (write) => api.slothlet.context.run.self({}, (view) => write(view))],
		[
			"in a run.self opened inside another",
			(write) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, (view) => write(view)))
		]
	];

	describe.each([NO_RULES, DENY_ALL, DENY_OWN])("%s", (_title, rules) => {
		describe.each(PLACES)("%s", (_where, from) => {
			it("accepts a write of the setter's own node", async () => {
				await make(rules);
				const seen = await from((view) => ({ code: codeOf(() => (view.data.obj.own = 5)), held: view.data.obj.store }));
				expect(seen).toEqual({ code: OK, held: 5 });
			});

			it.each([
				["deep", (obj) => obj.plug.val],
				["deeper", (obj) => obj.plug.nest.val]
			])("refuses a setter's write of a module mounted beneath its node (%s)", async (key, read) => {
				await make(rules);
				const seen = await from((view) => ({ code: codeOf(() => (view.data.obj[key] = 4)), held: read(view.data.obj) }));
				expect(REFUSED.has(seen.code)).toBe(true);
				expect(seen.held).toBe(0);
			});

			it("refuses a setter's write of the framework's own key", async () => {
				await make(rules);
				const code = await from((view) => codeOf(() => (view.data.obj.internal = {})));
				expect(code).toBe("PERMISSION_DENIED");
			});
		});

		it(`${rules.length === 0 ? "accepts" : "refuses"} a write the setter makes after an await, as the module's own`, async () => {
			await make(rules);
			api.data.obj.after = 6;
			const code = await api.data.pending();
			expect(code).toBe(rules.length === 0 ? OK : "PERMISSION_DENIED");
			expect(api.data.obj.store).toBe(rules.length === 0 ? 6 : 1);
		});
	});

	describe.each([DENY_ALL, DENY_OWN])("%s", (_title, rules) => {
		it("refuses the host's own call of a function that writes", async () => {
			await make(rules);
			expect(codeOf(() => api.data.writeStore(5))).toBe("PERMISSION_DENIED");
			expect(api.data.obj.store).toBe(1);
		});

		it("refuses a function of the setter's module the setter calls", async () => {
			await make(rules);
			expect(codeOf(() => (api.data.obj.viaCall = 7))).toBe("PERMISSION_DENIED");
			expect(api.data.obj.store).toBe(1);
		});

		it("refuses it in a run.self the host opened too", async () => {
			await make(rules);
			const code = await api.slothlet.context.run.self({}, (view) => codeOf(() => (view.data.obj.viaCall = 7)));
			expect(code).toBe("PERMISSION_DENIED");
			expect(api.data.obj.store).toBe(1);
		});
	});

	it("refuses what another module's getter the setter reads writes", async () => {
		await make(DENY_ALL[1]);
		expect(codeOf(() => (api.data.obj.viaGuest = 1))).toBe("PERMISSION_DENIED");
		expect(api.data.obj.store).toBe(1);
	});

	it("refuses a built-in another module handed over to write the setter's node", async () => {
		await make(DENY_ALL[1]);
		expect(codeOf(() => (api.data.obj.viaTool = 8))).toBe("PERMISSION_DENIED");
		expect(api.data.obj.store).toBe(1);
	});

	it("holds a second instance's rules when a setter of the first writes into it", async () => {
		await make([]);
		second = await slothlet({
			base: CFG,
			runtime,
			mode,
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [{ caller: "**", target: "cfg.**:write", effect: "deny" }],
				caller: { attribution }
			}
		});
		const first = await slothlet({
			base: CFG,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [], caller: { attribution } }
		});
		try {
			globalThis.__narrow1516B = second;
			await first.cfg.obj;
			await second.cfg.obj;
			expect(codeOf(() => (first.cfg.obj.own = 5))).toBe(OK);
			expect(first.cfg.obj.store).toBe(5);
			expect(codeOf(() => (first.cfg.obj.viaB = 3))).toBe("PERMISSION_DENIED");
			expect(second.cfg.obj.store).toBe(1);
		} finally {
			await first.slothlet.shutdown();
		}
	});
});
