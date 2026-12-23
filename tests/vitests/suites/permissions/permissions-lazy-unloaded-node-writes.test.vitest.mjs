/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-lazy-unloaded-node-writes.test.vitest.mjs
 *	@Date: 2026-12-23T10:20:00-08:00 (1798050000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:04:16-08:00 (1798056256)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's write on a member of a node that has not loaded yet is judged from the rules alone
 * (#2264): under a deny default the write is refused at the write, also when the member would turn out to be new,
 * because nobody can tell before the file loads what the module's own file brings — the refusal's hint (the error's
 * `hint`, not its message) says the node has not loaded and to await it first. An explicit allow rule still allows
 * it, the host is never refused, and with the system off or disabled nothing is refused. Once the node has loaded,
 * the write answers as it does on a loaded node.
 *
 * Fixture: written at `tmp/permissions-lazy-unloaded-node-writes` by the suite, so the writer module is the suite's
 * own.
 *
 * @module tests/vitests/suites/permissions/permissions-lazy-unloaded-node-writes
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import slothletInstance from "@cldmv/slothlet";

/**
 * Create an instance with `permissions.provenance` pinned off (#597, #682): under vitest this file's code is
 * transformed, so it cannot be verified as the host's own source.
 * @param {object} config - The instance's configuration.
 * @returns {Promise<object>} The api.
 */
const slothlet = (config) =>
	slothletInstance(config?.permissions ? { ...config, permissions: { caller: { provenance: false }, ...config.permissions } } : config);

const ROOT = path.join(process.cwd(), "tmp", "permissions-lazy-unloaded-node-writes");
const BASE = path.join(ROOT, "api");
const WRITER = path.join(ROOT, "writer-own-module");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "math"), { recursive: true });
	mkdirSync(path.join(BASE, "writer"), { recursive: true });
	mkdirSync(WRITER, { recursive: true });
	writeFileSync(path.join(BASE, "math", "pi.mjs"), "export const pi = 3;\n");
	// The writer of the base module, and one mounted as its own module by `add()`, for the ownership rows.
	writeFileSync(
		path.join(BASE, "writer", "writer.mjs"),
		WRITER_CODE(["writeOwn", "writeExisting", "defineExisting", "deleteExisting", "dropKept"])
	);
	writeFileSync(path.join(WRITER, "writer.mjs"), WRITER_CODE(["writeExisting"]));
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * The writer module's code, as its own file: every function answers what the write it makes came to.
 * @param {string[]} names - The functions the file carries.
 * @returns {string} The file's source.
 */
function WRITER_CODE(names) {
	const members = {
		writeOwn: [
			"export async function writeOwn() {",
			"\ttry {",
			"\t\tself.math.n = 5;",
			"\t\treturn `done: ${self.math.n}`;",
			"\t} catch (error) {",
			'\t\treturn `refused: ${error.code ?? error.name}: ${error.message}${error.hint ? ` — ${error.hint}` : ""}`;',
			"\t}",
			"}"
		],
		writeExisting: [
			"export async function writeExisting() {",
			"\ttry {",
			'\t\tself.math.pi = "mod";',
			"\t\treturn `done: ${self.math.pi}`;",
			"\t} catch (error) {",
			'\t\treturn `refused: ${error.code ?? error.name}: ${error.message}${error.hint ? ` — ${error.hint}` : ""}`;',
			"\t}",
			"}"
		],
		defineExisting: [
			"export function defineExisting() {",
			"\ttry {",
			'\t\tObject.defineProperty(self.math, "pi", { value: "mod", configurable: true });',
			"\t\treturn `done: ${self.math.pi}`;",
			"\t} catch (error) {",
			'\t\treturn `refused: ${error.code ?? error.name}: ${error.message}${error.hint ? ` — ${error.hint}` : ""}`;',
			"\t}",
			"}"
		],
		deleteExisting: [
			"export function deleteExisting() {",
			"\ttry {",
			"\t\tdelete self.math.pi;",
			"\t\treturn `done: ${String(self.math.pi)}`;",
			"\t} catch (error) {",
			'\t\treturn `refused: ${error.code ?? error.name}: ${error.message}${error.hint ? ` — ${error.hint}` : ""}`;',
			"\t}",
			"}"
		],
		dropKept: [
			"export function dropKept() {",
			"\ttry {",
			"\t\tdelete self.math.customFlag;",
			'\t\treturn "done";',
			"\t} catch (error) {",
			"\t\treturn `refused: ${error.code ?? error.name}`;",
			"\t}",
			"}"
		]
	};
	return ['import { self } from "@cldmv/slothlet/runtime";', ...names.flatMap((name) => members[name]), ""].join("\n");
}

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = [
	{ runtime: "async", name: "async" },
	{ runtime: "live", name: "live" }
];

describe.each(CONFIGS)("a module's write on an unloaded node's member (#2264) — lazy / $name", ({ runtime }) => {
	/** The api under test. @type {object} */
	let api;

	afterEach(async () => {
		if (api?.slothlet.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Boot with the given permissions and answer what the writer module's write came to.
	 * @param {object|null} permissions - The permissions config, or null for none.
	 * @returns {Promise<string>} The writer's answer.
	 */
	async function writeOutcome(permissions) {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true, ...(permissions ? { permissions } : {}) });
		return api.writer.writeOwn();
	}

	it("a deny default refuses the write, and the message says the node has not loaded", async () => {
		const outcome = await writeOutcome({ mode: "on", policy: "deny", rules: [] });
		expect(outcome).toMatch(/^refused: PERMISSION_DENIED/);
		// The hint rides on the error (`error.hint`), not in the message: the writer answers it beside the message.
		expect(outcome).toMatch(/has not loaded/);
		// Nothing landed, so the member is not there once the node has loaded.
		await api.math;
		expect(api.math.n).toBeUndefined();
	});

	it("an allow default lets the write through", async () => {
		expect(await writeOutcome({ mode: "on", policy: "allow", rules: [] })).toBe("done: 5");
	});

	it("an explicit allow rule for the caller lets the write through", async () => {
		const outcome = await writeOutcome({
			mode: "on",
			policy: "deny",
			rules: [{ caller: "writer.**", target: "math.**", effect: "allow" }]
		});
		expect(outcome).toBe("done: 5");
	});

	it("with the system off nothing is refused", async () => {
		expect(await writeOutcome(false)).toBe("done: 5");
	});

	it("with the system disabled nothing is refused", async () => {
		expect(await writeOutcome({ mode: "disabled" })).toBe("done: 5");
	});

	it("after the node has loaded the write answers as it does on a loaded node", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true, permissions: { mode: "on", policy: "deny", rules: [] } });
		await api.math;
		// The module has no rule for math, so the loaded node refuses it as eager mode does.
		expect(await api.writer.writeOwn()).toMatch(/^refused: PERMISSION_DENIED/);
	});

	it("a write at a member the node's file brings is refused before the load, and the member stands", async () => {
		const outcome = await writeOutcome({ mode: "on", policy: "deny", rules: [] });
		expect(outcome).toMatch(/^refused: PERMISSION_DENIED/);
		// A member the file brings answers once its node has loaded; before that the node hands a waiting stand-in,
		// and awaiting the folder node does not load the file's node — await the member's own node.
		await api.math.pi;
		expect(api.math.pi.pi).toBe(3);
	});

	it("a definition over a member the node's file brings is refused before the load, and the member stands", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true, permissions: { mode: "on", policy: "deny", rules: [] } });
		expect(await api.writer.defineExisting()).toMatch(/^refused: PERMISSION_DENIED/);
		// A member the file brings answers once its node has loaded; before that the node hands a waiting stand-in,
		// and awaiting the folder node does not load the file's node — await the member's own node.
		await api.math.pi;
		expect(api.math.pi.pi).toBe(3);
	});

	it("a delete of a member the node's file brings is refused before the load, and the member stands", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true, permissions: { mode: "on", policy: "deny", rules: [] } });
		expect(await api.writer.deleteExisting()).toMatch(/^refused: PERMISSION_DENIED/);
		// A member the file brings answers once its node has loaded; before that the node hands a waiting stand-in,
		// and awaiting the folder node does not load the file's node — await the member's own node.
		await api.math.pi;
		expect(api.math.pi.pi).toBe(3);
	});

	it("an explicit deny on the write refuses it as a loaded node would", async () => {
		const outcome = await writeOutcome({
			mode: "on",
			policy: "allow",
			rules: [{ caller: "writer.**", target: "math.**:write", effect: "deny" }]
		});
		expect(outcome).toMatch(/^refused: PERMISSION_DENIED/);
	});

	it("a writer of another module is refused as a loaded node would refuse it", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true, permissions: { mode: "on", policy: "deny", rules: [] } });
		await api.slothlet.api.add("writer2", WRITER);
		// The mounted writer is its own module: the base module's math is not its tree, and the ownership rule
		// refuses the write as it does on a loaded node.
		expect(await api.writer2.writer.writeExisting()).toMatch(/^refused: LOOSE_SET_NOT_OWNED/);
		// A member the file brings answers once its node has loaded; before that the node hands a waiting stand-in,
		// and awaiting the folder node does not load the file's node — await the member's own node.
		await api.math.pi;
		expect(api.math.pi.pi).toBe(3);
	});

	it("a kept member's refused delete throws and the member survives", async () => {
		api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true, permissions: { mode: "on", policy: "deny", rules: [] } });
		await api.math;
		api.math.customFlag = "kept";
		await api.slothlet.api.reload("math");
		expect(await api.writer.dropKept()).toBe("refused: PERMISSION_DENIED");
		expect(api.math.customFlag).toBe("kept");
	});
});
