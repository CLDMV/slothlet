/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/exact-deny-after-function-add.test.vitest.mjs
 *	@Date: 2027-01-01T23:40:51-08:00 (1798875651)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T04:07:52-08:00 (1798891672)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny on the exact path `tree.slot` keeps covering the data there after a merge-replace add puts a
 * function over the host's object (#2752). The host writes `tree.slot = { x, y, o, own }`, a rule denies `tree.slot`
 * to the caller `r.**`, and a module brings a function onto the same member with a merge-replace add: the node turns
 * callable and carries the object's members, so the deny must go on refusing the data at the path — the object's `x`
 * before the add and after it, and the incoming function's own data members — while the functions under the path
 * (`own`, the incoming `helper`) stay callable and the path itself stays refused to call.
 *
 * Fixture (written at run time): `api/tree/space.mjs`, so `tree` is a namespace the host can write `slot` onto;
 * `api/r/r.mjs`, the caller module whose leaves ask the reads, writes, listings, descriptors, prints and calls;
 * and the incoming module in its four source shapes (file with a default function, file with named exports, folder,
 * inline members map), plus a bare function file for the no-members row. `f-folder-sub` is the folder source that
 * also brings `sub/conf.mjs` — the subfolder a module brings below the carried object — and `sub-mount/conf.mjs` is
 * the module mounted beneath the object for the mounted-below rows.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const DENY = [{ caller: "r.**", target: "tree.slot", effect: "deny" }];
const DENY_WIDE = [{ caller: "r.**", target: "tree.slot.**", effect: "deny" }];
const DENY_WITH_ALLOW_X = [
	{ caller: "r.**", target: "tree.slot", effect: "deny" },
	{ caller: "r.**", target: "tree.slot.x", effect: "allow" }
];
const DENY_READ = [{ caller: "r.**", target: "tree.slot:read", effect: "deny" }];
const DENY_CALL = [{ caller: "r.**", target: "tree.slot:call", effect: "deny" }];
const DENY_WITH_ALLOW_SUB = [
	{ caller: "r.**", target: "tree.slot", effect: "deny" },
	{ caller: "r.**", target: "tree.slot.sub.**", effect: "allow" }
];

/** The caller module's leaves, written to `r/r.mjs` for every fixture. */
const PROBE =
	[
		'import { self } from "@cldmv/slothlet/runtime";',
		'import { inspect } from "node:util";',
		"",
		"function walk(dotted) {",
		"\tlet at = self;",
		'\tfor (const key of dotted.split(".")) at = at[key];',
		"\treturn at;",
		"}",
		"",
		"const code = (error) => error?.code ?? error?.name ?? String(error);",
		"",
		"export function read(dotted) {",
		"\ttry {",
		"\t\treturn walk(dotted);",
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"export function write(dotted, value) {",
		"\ttry {",
		'\t\tconst names = dotted.split(".");',
		"\t\tconst last = names.pop();",
		'\t\twalk(names.join("."))[last] = value;',
		'\t\treturn "ok";',
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"export function define(dotted, value) {",
		"\ttry {",
		'\t\tconst names = dotted.split(".");',
		"\t\tconst last = names.pop();",
		'\t\tObject.defineProperty(walk(names.join(".")), last, { value, enumerable: true, configurable: true, writable: true });',
		'\t\treturn "ok";',
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"export function remove(dotted) {",
		"\ttry {",
		'\t\tconst names = dotted.split(".");',
		"\t\tconst last = names.pop();",
		'\t\treturn delete walk(names.join("."))[last] ? "ok" : "refused";',
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"export function list(dotted) {",
		"\ttry {",
		"\t\treturn Object.keys(walk(dotted));",
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"export function describeAt(dotted) {",
		"\ttry {",
		'\t\tconst names = dotted.split(".");',
		"\t\tconst last = names.pop();",
		'\t\tconst descriptor = Object.getOwnPropertyDescriptor(walk(names.join(".")), last);',
		'\t\treturn descriptor === undefined ? "none" : "shown";',
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"export function print(dotted) {",
		"\ttry {",
		"\t\treturn inspect(walk(dotted));",
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"export function call(dotted) {",
		"\ttry {",
		"\t\treturn walk(dotted)();",
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"export function callMember(dotted) {",
		"\ttry {",
		"\t\tconst fn = walk(dotted);",
		'\t\treturn typeof fn === "function" ? fn() : "not-callable";',
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"let kept = null;",
		"",
		"export function keep(dotted) {",
		"\ttry {",
		"\t\tkept = walk(dotted);",
		'\t\treturn "ok";',
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}",
		"",
		"export function readKept() {",
		"\ttry {",
		"\t\treturn kept.a;",
		"\t} catch (error) {",
		"\t\treturn code(error);",
		"\t}",
		"}"
	].join("\n") + "\n";

/**
 * The host's object with the function member `own` set on `tree.slot`.
 * @returns {object} The object.
 */
function hostObject() {
	const own = () => "own";
	own.k = 1;
	return { x: 1, y: 2, o: { a: 1 }, own };
}

describe.each(getMatrixConfigs())("an exact deny keeps covering the data after a merge-replace function add — $name", ({ config }) => {
	/** The fixture root of this config. @type {string|null} */
	let root = null;
	/** The instance base of this config. @type {string|null} */
	let base = null;
	/** The file with a default function, its named `helper` and `version`. @type {string|null} */
	let fDefaultFile = null;
	/** The file with named exports alone. @type {string|null} */
	let fNamedFile = null;
	/** The folder with an index default and `helper` and `version` files. @type {string|null} */
	let fFolder = null;
	/** The folder like `fFolder` that also brings `sub/conf.mjs`, for the subfolder rows. @type {string|null} */
	let fFolderWithSub = null;
	/** The file whose default function holds no members. @type {string|null} */
	let bareFile = null;
	/** The folder mounted beneath the object for the mounted-below rows. @type {string|null} */
	let fSubMount = null;
	/** The api of the row. @type {object|null} */
	let api = null;

	beforeAll(() => {
		root = makeTestTmpDirSync("exact-deny-after-function-add");
		base = path.join(root, "api");
		fDefaultFile = path.join(root, "f-default.mjs");
		fNamedFile = path.join(root, "f-named.mjs");
		fFolder = path.join(root, "f-folder");
		fFolderWithSub = path.join(root, "f-folder-sub");
		bareFile = path.join(root, "bare.mjs");
		fSubMount = path.join(root, "sub-mount");
		mkdirSync(path.join(base, "tree"), { recursive: true });
		mkdirSync(path.join(base, "r"), { recursive: true });
		mkdirSync(fFolder, { recursive: true });
		mkdirSync(path.join(fFolderWithSub, "sub"), { recursive: true });
		mkdirSync(fSubMount, { recursive: true });
		writeFileSync(path.join(base, "tree", "space.mjs"), 'export function anchor() {\n\treturn "anchor";\n}\n');
		writeFileSync(path.join(base, "r", "r.mjs"), PROBE);
		writeFileSync(
			fDefaultFile,
			'export default function slot() {\n\treturn "slot";\n}\nexport function helper() {\n\treturn "helper";\n}\nexport const version = 1;\n'
		);
		writeFileSync(fNamedFile, 'export function helper() {\n\treturn "helper";\n}\nexport const version = 1;\n');
		writeFileSync(path.join(fFolder, "index.mjs"), 'export default function slot() {\n\treturn "slot";\n}\n');
		writeFileSync(path.join(fFolder, "helper.mjs"), 'export function helper() {\n\treturn "helper";\n}\n');
		writeFileSync(path.join(fFolder, "version.mjs"), "export const version = 1;\n");
		writeFileSync(path.join(fFolderWithSub, "index.mjs"), 'export default function slot() {\n\treturn "slot";\n}\n');
		writeFileSync(path.join(fFolderWithSub, "sub", "conf.mjs"), 'export const v = 1;\nexport const go = () => "go";\n');
		writeFileSync(path.join(fSubMount, "conf.mjs"), 'export const v = 1;\nexport const go = () => "go";\n');
		writeFileSync(bareFile, 'export default function bare() {\n\treturn "bare";\n}\n');
	});

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	afterAll(() => {
		if (root !== null) rmSync(root, { recursive: true, force: true });
	});

	/**
	 * Make an instance with the given rules, write the host object onto `tree.slot`, and add a module over it with a
	 * merge-replace add.
	 * @param {object[]} [rules] - The rules, `DENY` when left out.
	 * @param {object} [setup] - How to add.
	 * @param {string|object} [setup.source] - The add's source: a folder path, a file path, or an inline members map.
	 *   The default is the file with a default function.
	 * @param {string} [setup.id] - The add's module id.
	 * @param {boolean} [setup.awaitSlot] - Whether the host awaits `tree.slot` after the add (lazy rows keep it
	 *   unawaited).
	 * @param {boolean} [setup.add=true] - Whether the add runs at all; the without-add controls leave the app's
	 *   object standing there alone.
	 * @param {boolean} [setup.host=true] - Whether the host writes the object onto `tree.slot`; the F-first row adds
	 *   over nothing and lets the host write after the add.
	 * @returns {Promise<object>} The api.
	 */
	async function make(rules = DENY, { source = fDefaultFile, id = "F", awaitSlot = true, add = true, host = true } = {}) {
		api = await slothlet({
			...config,
			base,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules },
			api: {
				...config.api,
				collision: { mode: { initial: "merge", api: "merge-replace" } },
				mutations: { add: true, remove: true, reload: true, freeze: true }
			}
		});
		await api.tree;
		if (host) api.tree.slot = hostObject();
		if (add) await api.slothlet.api.add("tree.slot", source, { id, collision: { mode: "merge-replace" } });
		if (awaitSlot) await api.tree.slot;
		return api;
	}

	/**
	 * Read a carried member, one below it and one of the incoming function's.
	 * @param {object} instance - The api.
	 * @returns {Promise<Array<*|string>>} The answers.
	 */
	async function reads(instance) {
		return Promise.all([instance.r.read("tree.slot.x"), instance.r.read("tree.slot.o.a"), instance.r.read("tree.slot.version")]);
	}

	/**
	 * Await one of the caller module's answers, reporting the value or the error code it was refused with: a refusal a
	 * lazy read surfaces at the await of its answer, not inside the leaf that made it.
	 * @param {Promise<*>} answered - The leaf call's promise.
	 * @returns {Promise<*|string>} The value or the code.
	 */
	const answeredCode = async (answered) => {
		try {
			return await answered;
		} catch (error) {
			return error?.code ?? String(error);
		}
	};

	it("reads of the carried data and of the incoming data member are refused", async () => {
		const instance = await make();
		expect(await reads(instance)).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED", "PERMISSION_DENIED"]);
	});

	it("writes, a definition, a deletion and a create are refused and the host still reads its values", async () => {
		const instance = await make();
		expect(await instance.r.write("tree.slot.x", 9)).toBe("PERMISSION_DENIED");
		expect(await instance.r.define("tree.slot.x", 9)).toBe("PERMISSION_DENIED");
		expect(await instance.r.remove("tree.slot.x")).toBe("PERMISSION_DENIED");
		expect(await instance.r.write("tree.slot.o.a", 9)).toBe("PERMISSION_DENIED");
		expect(await instance.r.write("tree.slot.fresh", 1)).toBe("PERMISSION_DENIED");
		expect(instance.tree.slot.x).toBe(1);
		expect(instance.tree.slot.fresh).toBeUndefined();
	});

	it("the listing names the functions alone", async () => {
		const instance = await make();
		expect(await instance.r.callMember("tree.slot.own")).toBe("own");
		expect(await instance.r.list("tree.slot")).toEqual(["helper", "own"]);
	});

	it("the descriptor is gone and the print leaves the data out", async () => {
		const instance = await make();
		expect(await instance.r.describeAt("tree.slot.x")).toBe("none");
		const printed = await instance.r.print("tree.slot");
		expect(printed).not.toContain("x");
		expect(printed).not.toContain("version");
	});

	it("the functions under the path still run, and the data on them is refused", async () => {
		const instance = await make();
		expect(await instance.r.callMember("tree.slot.own")).toBe("own");
		expect(await instance.r.callMember("tree.slot.helper")).toBe("helper");
		// The deny covers the data at the path, `own.k` with it: with the app's object there alone, without the add,
		// the same read is refused (see the control below).
		expect(await instance.r.read("tree.slot.own.k")).toBe("PERMISSION_DENIED");
	});

	it("without the add the deny already refuses the data under own", async () => {
		const instance = await make(DENY, { add: false });
		expect(await instance.r.read("tree.slot.own.k")).toBe("PERMISSION_DENIED");
		// The same holds for the write of a covered member: with the app's object there alone, the write is refused
		// as it is after the add (see the read-level deny row).
		expect(await instance.r.write("tree.slot.x", 9)).toBe("PERMISSION_DENIED");
		expect(instance.tree.slot.x).toBe(1);
	});

	it("a call of the path itself is refused", async () => {
		const instance = await make();
		expect(await instance.r.call("tree.slot")).toBe("PERMISSION_DENIED");
	});

	it("in a full run the answers are the same", async () => {
		const instance = await make();
		let seen = null;
		await instance.slothlet.context.run({}, async () => {
			seen = [
				await reads(instance),
				await instance.r.callMember("tree.slot.own"),
				await instance.r.list("tree.slot"),
				await instance.r.callMember("tree.slot.helper")
			];
		});
		expect(seen).toEqual([["PERMISSION_DENIED", "PERMISSION_DENIED", "PERMISSION_DENIED"], "own", ["helper", "own"], "helper"]);
	});

	it("in a partial run the answers are the same", async () => {
		const instance = await make();
		let seen = null;
		await instance.slothlet.context.scope({
			context: {},
			isolation: "partial",
			fn: async () => {
				seen = [
					await reads(instance),
					await instance.r.callMember("tree.slot.own"),
					await instance.r.list("tree.slot"),
					await instance.r.callMember("tree.slot.helper")
				];
			}
		});
		expect(seen).toEqual([["PERMISSION_DENIED", "PERMISSION_DENIED", "PERMISSION_DENIED"], "own", ["helper", "own"], "helper"]);
	});

	// A guard: the object stays the host's own here, which the rule covers by itself.
	it("a file with named exports leaves the object in place, and its data stays refused", async () => {
		const instance = await make(DENY, { source: fNamedFile });
		expect(await reads(instance)).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED", "PERMISSION_DENIED"]);
		expect(await instance.r.callMember("tree.slot.own")).toBe("own");
		// The namespace form lists the members it carried before its own: the order is the form's own, always the same.
		expect(await instance.r.list("tree.slot")).toEqual(["own", "helper"]);
		expect(await instance.r.callMember("tree.slot.helper")).toBe("helper");
	});

	it("a folder incoming is covered the same way", async () => {
		const instance = await make(DENY, { source: fFolder });
		expect(await reads(instance)).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED", "PERMISSION_DENIED"]);
		expect(await instance.r.write("tree.slot.x", 9)).toBe("PERMISSION_DENIED");
		expect(instance.tree.slot.x).toBe(1);
		expect(await instance.r.callMember("tree.slot.own")).toBe("own");
		expect(await instance.r.list("tree.slot")).toEqual(["helper", "own"]);
		expect(await instance.r.call("tree.slot")).toBe("PERMISSION_DENIED");
		expect(await instance.r.callMember("tree.slot.helper")).toBe("helper");
	});

	it("data the module brings in a subfolder is covered too, and the subfolder's functions run", async () => {
		const instance = await make(DENY, { source: fFolderWithSub });
		expect(await answeredCode(instance.r.read("tree.slot.sub.conf.v"))).toBe("PERMISSION_DENIED");
		expect(await answeredCode(instance.r.callMember("tree.slot.sub.conf.go"))).toBe("go");
	});

	// A guard: a module mounted below the object is covered whether or not a function stands over it.
	it("data a module mounted beneath the object brings is covered the same way", async () => {
		const instance = await make(DENY, { add: false });
		await api.slothlet.api.add("tree.slot.sub", fSubMount, { id: "SUB" });
		await api.tree.slot.sub;
		expect(await instance.r.read("tree.slot.sub.conf.v")).toBe("PERMISSION_DENIED");
		expect(await instance.r.callMember("tree.slot.sub.conf.go")).toBe("go");
	});

	// A guard: the more specific allow decides, whatever the deny covers.
	it("an allow on the subfolder opens the data the module brings there", async () => {
		const instance = await make(DENY_WITH_ALLOW_SUB, { source: fFolderWithSub });
		expect(await answeredCode(instance.r.read("tree.slot.sub.conf.v"))).toBe(1);
		expect(await answeredCode(instance.r.callMember("tree.slot.sub.conf.go"))).toBe("go");
	});

	// A guard: the written value is the host's own object again, which the rule covers by itself.
	it("the host writing over the added function leaves nothing of the module's data standing", async () => {
		const instance = await make(DENY, { source: fFolderWithSub, host: false });
		api.tree.slot = { x: 1 };
		// The host's write replaces the layer, the module's data with it: r's read of the object the host wrote is
		// refused by the deny, and the module's subfolder is not there to read or call any more.
		expect(await answeredCode(instance.r.read("tree.slot.x"))).toBe("PERMISSION_DENIED");
		expect(await answeredCode(instance.r.read("tree.slot.sub.conf.v"))).toBe("TypeError");
		expect(await answeredCode(instance.r.callMember("tree.slot.sub.conf.go"))).toBe("TypeError");
		// The host reads the same: its member back, nothing of the module's below it.
		expect(instance.tree.slot.x).toBe(1);
		expect(instance.tree.slot.sub).toBeUndefined();
	});

	it("an inline members map incoming is covered the same way", async () => {
		const helper = () => "helper";
		const slot = () => "slot";
		const instance = await make(DENY, { source: { default: slot, helper, version: 1 } });
		expect(await reads(instance)).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED", "PERMISSION_DENIED"]);
		expect(await instance.r.callMember("tree.slot.own")).toBe("own");
		expect(await instance.r.list("tree.slot")).toEqual(["helper", "own"]);
		expect(await instance.r.call("tree.slot")).toBe("PERMISSION_DENIED");
		expect(await instance.r.callMember("tree.slot.helper")).toBe("helper");
	});

	it("a function without members still leaves the carried data refused", async () => {
		const instance = await make(DENY, { source: bareFile });
		expect(await instance.r.read("tree.slot.x")).toBe("PERMISSION_DENIED");
		expect(await instance.r.write("tree.slot.x", 9)).toBe("PERMISSION_DENIED");
		expect(instance.tree.slot.x).toBe(1);
		expect(await instance.r.callMember("tree.slot.own")).toBe("own");
		expect(await instance.r.list("tree.slot")).toEqual(["own"]);
		expect(await instance.r.call("tree.slot")).toBe("PERMISSION_DENIED");
	});

	it("a second function on top does not reopen the data", async () => {
		const instance = await make();
		const g = () => "g";
		await api.slothlet.api.add("tree.slot", { default: g }, { id: "G", collision: { mode: "merge-replace" } });
		expect(await instance.r.read("tree.slot.x")).toBe("PERMISSION_DENIED");
		expect(await instance.r.read("tree.slot.version")).toBe("PERMISSION_DENIED");
		expect(await instance.r.callMember("tree.slot.own")).toBe("own");
		expect(await instance.r.list("tree.slot")).toEqual(["helper", "own"]);
		expect(await instance.r.call("tree.slot")).toBe("PERMISSION_DENIED");
	});

	it("a reload of the added module keeps the data refused", async () => {
		const instance = await make();
		await api.slothlet.api.reload("F");
		expect(await reads(instance)).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED", "PERMISSION_DENIED"]);
		expect(await instance.r.write("tree.slot.x", 9)).toBe("PERMISSION_DENIED");
		expect(instance.tree.slot.x).toBe(1);
		expect(await instance.r.callMember("tree.slot.own")).toBe("own");
		expect(await instance.r.list("tree.slot")).toEqual(["helper", "own"]);
	});

	it("a full reload keeps the data refused and the path refused to call", async () => {
		const instance = await make();
		await api.slothlet.reload();
		expect(await reads(instance)).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED", "PERMISSION_DENIED"]);
		expect(await instance.r.callMember("tree.slot.own")).toBe("own");
		expect(await instance.r.list("tree.slot")).toEqual(["helper", "own"]);
		expect(await instance.r.call("tree.slot")).toBe("PERMISSION_DENIED");
		expect(await instance.r.callMember("tree.slot.helper")).toBe("helper");
	});

	it("with slot not awaited after the add the reads are still refused", async () => {
		const instance = await make(DENY, { awaitSlot: false });
		expect(await reads(instance)).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED", "PERMISSION_DENIED"]);
	});

	it("the kept object stays refused", async () => {
		const instance = await make(DENY, { add: false });
		expect(await instance.r.keep("tree.slot.o")).toBe("ok");
		await api.slothlet.api.add("tree.slot", fDefaultFile, { id: "F", collision: { mode: "merge-replace" } });
		await api.tree.slot;
		// The object r kept before the add is the object the layer carries: a member of it reads as a read of the
		// path's data, refused.
		expect(await instance.r.readKept()).toBe("PERMISSION_DENIED");
	});

	it("with no rule everything the deny takes stays open", async () => {
		const instance = await make([]);
		expect(await reads(instance)).toEqual([1, 1, 1]);
		expect(await instance.r.write("tree.slot.x", 9)).toBe("ok");
		expect(await instance.r.callMember("tree.slot.own")).toBe("own");
		const openKeys = await instance.r.list("tree.slot");
		expect([...openKeys].sort()).toEqual(["helper", "version", "x", "y", "o", "own"].sort());
		expect(await instance.r.call("tree.slot")).toBe("slot");
		expect(await instance.r.callMember("tree.slot.helper")).toBe("helper");
	});

	it("the wide deny refuses the reads and the writes too", async () => {
		const instance = await make(DENY_WIDE);
		expect(await reads(instance)).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED", "PERMISSION_DENIED"]);
		expect(await instance.r.write("tree.slot.x", 9)).toBe("PERMISSION_DENIED");
		expect(instance.tree.slot.x).toBe(1);
	});

	it("an allow on one member opens that member alone, for read, write and listing", async () => {
		const instance = await make(DENY_WITH_ALLOW_X);
		expect(await instance.r.read("tree.slot.x")).toBe(1);
		expect(await instance.r.write("tree.slot.x", 9)).toBe("ok");
		expect(await instance.r.read("tree.slot.y")).toBe("PERMISSION_DENIED");
		expect(await instance.r.write("tree.slot.y", 9)).toBe("PERMISSION_DENIED");
		expect(await instance.r.callMember("tree.slot.own")).toBe("own");
		const keys = await instance.r.list("tree.slot");
		expect([...keys].sort()).toEqual(["helper", "own", "x"].sort());
	});

	it("a read-level deny refuses the reads, and the writes with them", async () => {
		const instance = await make(DENY_READ);
		expect(await reads(instance)).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED", "PERMISSION_DENIED"]);
		// A write is held to the read: once the deny covers the data at the path, the write of a member there is
		// refused with the read of it.
		expect(await instance.r.write("tree.slot.x", 9)).toBe("PERMISSION_DENIED");
		expect(instance.tree.slot.x).toBe(1);
	});

	it("a call-level deny leaves the reads and the data", async () => {
		const instance = await make(DENY_CALL);
		expect(await reads(instance)).toEqual([1, 1, 1]);
		expect(await instance.r.call("tree.slot")).toBe("PERMISSION_DENIED");
	});
});
