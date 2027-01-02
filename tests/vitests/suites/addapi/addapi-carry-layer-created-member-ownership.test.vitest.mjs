/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-carry-layer-created-member-ownership.test.vitest.mjs
 *	@Date: 2027-01-02T00:38:11-08:00 (1798879091)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T00:51:43-08:00 (1798879903)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member another module creates on a function a merge-replace add carried onto the host's object stays
 * that module's (#2752). The host writes `tree.slot = { x: 1 }` and a module brings a function onto the same member
 * with a merge-replace add: the node turns callable and carries the object's members, and it is the function that
 * stands there — not a value the api holds — so a member module `P` creates on it (assigned, defined, or a function)
 * is owned by `P`, and removing `P` removes it. The same answer holds the grants honest: under `policy: "deny"`, an
 * allow rule on the member's own path grants `P`'s write there, and a deny on `tree.slot` with a wider allow still
 * lets `P` create beneath it.
 *
 * Fixture (written at run time): `api/tree/space.mjs`, so `tree` is a namespace the host can write `slot` onto, and
 * `p/p.mjs`, the module whose leaves make the members and whose removal the rows follow.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";
import { resolveWrapper } from "#handlers/unified-wrapper";

/** The caller module's leaves, written to `p/p.mjs`. */
const P_MODULE =
	[
		'import { self } from "@cldmv/slothlet/runtime";',
		"",
		"const code = (error) => error?.code ?? error?.name ?? String(error);",
		"",
		"export function writeMade() {",
		"\ttry {",
		"\t\tself.tree.slot.made = 5;",
		'\t\treturn "ok";',
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"export function defineMade() {",
		"\ttry {",
		'\t\tObject.defineProperty(self.tree.slot, "made", { value: 7, enumerable: true, configurable: true, writable: true });',
		'\t\treturn "ok";',
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"export function writeMadeFn() {",
		"\ttry {",
		'\t\tself.tree.slot.made = () => "made";',
		'\t\treturn "ok";',
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"export function writeFresh() {",
		"\ttry {",
		"\t\tself.tree.slot.fresh = 1;",
		'\t\treturn "ok";',
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}"
	].join("\n") + "\n";

describe.each(getMatrixConfigs())("a member created on a carried function stays its creator's — $name", ({ config }) => {
	/** The fixture root of this config. @type {string|null} */
	let root = null;
	/** The instance base of this config. @type {string|null} */
	let base = null;
	/** The file with the default function the add carries onto `tree.slot`. @type {string|null} */
	let fFile = null;
	/** The caller module's folder. @type {string|null} */
	let pDir = null;
	/** The api of the row. @type {object|null} */
	let api = null;

	beforeAll(() => {
		root = makeTestTmpDirSync("carry-layer-created-member-ownership");
		base = path.join(root, "api");
		fFile = path.join(root, "f.mjs");
		pDir = path.join(root, "p");
		mkdirSync(path.join(base, "tree"), { recursive: true });
		mkdirSync(pDir, { recursive: true });
		writeFileSync(path.join(base, "tree", "space.mjs"), 'export function anchor() {\n\treturn "anchor";\n}\n');
		writeFileSync(
			fFile,
			'export default function slot() {\n\treturn "slot";\n}\nexport function helper() {\n\treturn "helper";\n}\nexport const version = 1;\n'
		);
		writeFileSync(path.join(pDir, "p.mjs"), P_MODULE);
	});

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	afterAll(() => {
		if (root !== null) rmSync(root, { recursive: true, force: true });
	});

	/**
	 * Make an instance with the given permissions config, write the host object onto `tree.slot`, add the function
	 * over it with a merge-replace add, and mount the caller module at `p`.
	 * @param {object|undefined} [permissions] - The permissions config; undefined for none.
	 * @returns {Promise<object>} The api.
	 */
	async function make(permissions) {
		api = await slothlet({
			...config,
			base,
			silent: true,
			...(permissions === undefined ? {} : { permissions }),
			api: {
				...config.api,
				collision: { mode: { initial: "merge", api: "merge-replace" } },
				mutations: { add: true, remove: true, reload: true, freeze: true }
			}
		});
		await api.tree;
		api.tree.slot = { x: 1 };
		await api.slothlet.api.add("tree.slot", fFile, { id: "F", collision: { mode: "merge-replace" } });
		await api.tree.slot;
		await api.slothlet.api.add("p", pDir, { id: "P" });
		return api;
	}

	/**
	 * The module that currently owns a path, read off the ownership registry.
	 * @param {object} instance - The api.
	 * @param {string} dotted - The api path.
	 * @returns {string|null} The owner's module id, or null when none is recorded.
	 */
	const ownerOf = (instance, dotted) =>
		resolveWrapper(instance.tree).____slothlet.handlers.ownership?.getCurrentOwner(dotted)?.moduleID ?? null;

	it("with the permission system off, a member P assigns on the carried function is P's, and removing P removes it", async () => {
		const instance = await make();
		expect(await instance.p.writeMade()).toBe("ok");
		expect(instance.tree.slot.made).toBe(5);
		expect(ownerOf(instance, "tree.slot.made")).toBe("P");
		await api.slothlet.api.remove("P");
		expect(instance.tree.slot.made).toBeUndefined();
	});

	it("with the permission system off, a member P defines on the carried function is P's, and removing P removes it", async () => {
		const instance = await make();
		expect(await instance.p.defineMade()).toBe("ok");
		expect(instance.tree.slot.made).toBe(7);
		expect(ownerOf(instance, "tree.slot.made")).toBe("P");
		await api.slothlet.api.remove("P");
		expect(instance.tree.slot.made).toBeUndefined();
	});

	it("with the permission system off, a function P creates on the carried function is P's, and removing P removes it", async () => {
		const instance = await make();
		expect(await instance.p.writeMadeFn()).toBe("ok");
		expect(typeof instance.tree.slot.made).toBe("function");
		expect(instance.tree.slot.made()).toBe("made");
		expect(ownerOf(instance, "tree.slot.made")).toBe("P");
		await api.slothlet.api.remove("P");
		expect(instance.tree.slot.made).toBeUndefined();
	});

	it("under policy deny, an allow on the member's own path grants P's write there", async () => {
		const instance = await make({
			mode: "on",
			policy: "deny",
			rules: [{ caller: "p.**", target: "tree.slot.made:full", effect: "allow" }]
		});
		expect(await instance.p.writeMade()).toBe("ok");
		expect(instance.tree.slot.made).toBe(5);
	});

	it("a deny on the path with a wider write allow still lets P create beneath it", async () => {
		const instance = await make({
			mode: "on",
			policy: "allow",
			rules: [
				{ caller: "p.**", target: "tree.slot", effect: "deny" },
				{ caller: "p.**", target: "tree.slot.**:write", effect: "allow" }
			]
		});
		expect(await instance.p.writeFresh()).toBe("ok");
		expect(instance.tree.slot.fresh).toBe(1);
	});
});
