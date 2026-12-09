/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/read-member-lint.test.vitest.mjs
 *	@Date: 2026-12-09T07:39:49-08:00 (1796830789)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T08:25:07-08:00 (1796833507)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The lint rule `slothlet/read-member`: in the files that decide reads of a node's members, a member of a
 * node's value is read only through the one function that reads it for the reader the read belongs to, and all of those
 * files pass it with nothing allowed beyond the reviewed list.
 *
 * @description
 * The rule follows a node's wrapper and its stored value through the file's scopes, closures included, under any local
 * name. It reports a computed read, a dotted read of the value, `Reflect.get` and a descriptor's getter, spread,
 * `Object.assign`, `JSON.stringify`, destructuring, `for…in` and the key, value and entry lists of what it follows. A
 * write, a read of slothlet's own field on a wrapper, and a line the reviewed list names are left alone, and a comment
 * that turns the rule off is itself reported. The list of files, of helpers and of reviewed lines lives in
 * `tools/ci/read-member.mjs`.
 *
 * @module tests/vitests/suites/permissions/read-member-lint
 */
import path from "node:path";
import fs from "node:fs";
import { describe, it, expect } from "vitest";
import { ESLint, Linter } from "eslint";
import globals from "globals";
import capturedIntrinsics from "../../../../tools/ci/eslint-captured-intrinsics.mjs";
import { FILES, HELPERS, ALLOWED } from "../../../../tools/ci/read-member.mjs";

const LAYER = "src/lib/handlers/unified-wrapper/";

const CONFIG = [
	{
		files: ["**/*.mjs"],
		languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: { ...globals.node, ...globals.browser } },
		plugins: { slothlet: capturedIntrinsics },
		rules: { "slothlet/read-member": "error" }
	}
];

/**
 * Lint one snippet with the rule alone.
 * @param {string} code - The file's source.
 * @param {string} [file] - The file's name, one of the files the rule covers by default.
 * @returns {number[]} The lines the rule reports, in order.
 */
function lint(code, file = `${LAYER}waiting.mjs`) {
	return new Linter({ configType: "flat" })
		.verify(code, CONFIG, file)
		.filter((message) => message.ruleId === "slothlet/read-member")
		.map((message) => message.line);
}

/** A method body with the wrapper alias the layer's methods take. */
const inLayer = (body) => `class Layer {\n\twalk(key, propChain, readOnBehalf) {\n\t\tconst wrapper = this;\n${body}\n\t}\n}\n`;

/** The line a snippet's `marker` comment is on, counting from 1. */
const lineOf = (code, marker = "// read") => code.split("\n").findIndex((line) => line.includes(marker)) + 1;

describe("slothlet/read-member > what it follows and reports", () => {
	it.each([
		["a computed read off a node's stored value", "const value = wrapper.____slothletInternal.impl[key]; // read"],
		["a dotted read off a node's stored value", "const name = wrapper.____slothletInternal.impl.name; // read"],
		[
			"a computed read off a local bound from the stored value",
			"const impl = wrapper.____slothletInternal.impl;\n\t\tconst value = impl[key]; // read"
		],
		[
			"a computed read off a local of any other name",
			"const held = wrapper.____slothletInternal.impl;\n\t\tconst alias = held;\n\t\tconst value = alias[key]; // read"
		],
		[
			"a computed read off a local assigned later",
			"let held;\n\t\theld = wrapper.____slothletInternal.impl;\n\t\tconst value = held[key]; // read"
		],
		["a computed read off the receiver of a method of the layer", "const value = this[key]; // read"],
		[
			"a computed read off a local bound from a destructured default",
			"const { held = wrapper.____slothletInternal.impl } = {};\n\t\tconst value = held[key]; // read"
		],
		["a computed read off a node resolved from a value", "const node = resolveWrapper(key);\n\t\tconst value = node[key]; // read"],
		["a computed read off a stand-in's node", "const node = standInNode(wrapper, propChain);\n\t\tconst value = node[key]; // read"],
		[
			"a computed read off a stand-in's member",
			"const node = standInMember(wrapper, propChain, key);\n\t\tconst value = node[key]; // read"
		],
		[
			"a walk variable reassigned from a member read",
			"let current = wrapper;\n\t\tfor (const chainProp of propChain) {\n\t\t\tcurrent = current[chainProp]; // read\n\t\t}"
		],
		["a read inside a closure a reader's read runs", "let current = wrapper;\n\t\treadOnBehalf(null, () => current[key]); // read"],
		[
			"a read of the value inside a closure a reader's read runs",
			"let current = wrapper;\n\t\treadOnBehalf(null, () => current.____slothletInternal.impl[key]); // read"
		],
		[
			"a read off what a reader's read returned",
			"let current = wrapper;\n\t\tlet result = readOnBehalf(null, () => current.___readImplMember(key));\n\t\tresult = result[propChain[0]]; // read"
		],
		[
			"a descriptor's getter off the stored value",
			"const impl = wrapper.____slothletInternal.impl;\n\t\tconst get = Reflect.getOwnPropertyDescriptor(impl, key).get; // read"
		],
		[
			"Reflect.get off the stored value",
			"const impl = wrapper.____slothletInternal.impl;\n\t\tconst value = Reflect.get(impl, key); // read"
		],
		["an object spread of the stored value", "const impl = wrapper.____slothletInternal.impl;\n\t\tconst copy = { ...impl }; // read"],
		["an array spread of the stored value", "const impl = wrapper.____slothletInternal.impl;\n\t\tconst copy = [...impl]; // read"],
		[
			"Object.assign from the stored value",
			"const impl = wrapper.____slothletInternal.impl;\n\t\tconst copy = Object.assign({}, impl); // read"
		],
		[
			"JSON.stringify of the stored value",
			"const impl = wrapper.____slothletInternal.impl;\n\t\tconst json = JSON.stringify(impl); // read"
		],
		[
			"a destructuring of the stored value",
			"const impl = wrapper.____slothletInternal.impl;\n\t\tconst { first } = impl; // read\n\t\treturn first;"
		],
		[
			"a for…in over the stored value",
			"const impl = wrapper.____slothletInternal.impl;\n\t\tfor (const name in impl) { // read\n\t\t\tvoid name;\n\t\t}"
		],
		["the values of the stored value", "const impl = wrapper.____slothletInternal.impl;\n\t\tconst all = Object.values(impl); // read"],
		["the entries of the stored value", "const impl = wrapper.____slothletInternal.impl;\n\t\tconst all = Object.entries(impl); // read"]
	])("reports %s", (_what, body) => {
		const code = inLayer(`\t\t${body}`);
		expect(lint(code)).toContain(lineOf(code));
	});

	it("reports a read of a captured Reflect or Object under the local name the file gives it", () => {
		const code =
			'import { Reflect as Pristine, Objects } from "#helpers/intrinsics";\n' +
			inLayer(
				"\t\tconst impl = wrapper.____slothletInternal.impl;\n\t\tconst a = Pristine.get(impl, key); // read a\n\t\tconst b = Objects.assign({}, impl); // read b\n\t\tconst c = Objects.entries(impl); // read c\n\t\tconst d = Objects.values(impl); // read d"
			);
		const lines = lint(code);
		for (const marker of ["// read a", "// read b", "// read c", "// read d"]) expect(lines).toContain(lineOf(code, marker));
	});

	it("reports a read off the first parameter of a listed helper", () => {
		expect(HELPERS).toContain("__descendRest");
		const code =
			"const __descendRest = (startValue, nextIndex) => {\n\tlet descended = startValue;\n\tdescended = descended[nextIndex]; // read\n\treturn descended;\n};\n";
		expect(lint(code)).toContain(lineOf(code));
	});

	it("reports every read of the stored value itself that the reviewed list does not name", () => {
		const code = inLayer("\t\tconst impl = wrapper.____slothletInternal.impl; // read\n\t\treturn impl;");
		expect(lint(code)).toContain(lineOf(code));
	});
});

describe("slothlet/read-member > what it leaves alone", () => {
	it("leaves a write alone", () => {
		const code = inLayer(
			"\t\tconst impl = wrapper.____slothletInternal.impl;\n\t\timpl[key] = 1; // write\n\t\tlet current = wrapper;\n\t\tcurrent[key] = 2; // write"
		);
		const lines = lint(code);
		expect(lines).not.toContain(lineOf(code, "// write"));
		expect(lines).not.toContain(code.split("\n").findLastIndex((line) => line.includes("// write")) + 1);
	});

	it("leaves a read of slothlet's own field on a wrapper alone", () => {
		const code = inLayer(
			"\t\tconst state = wrapper.____slothletInternal.state;\n\t\tconst mode = wrapper.____slothletInternal.mode;\n\t\tconst loaded = wrapper.___materialize();\n\t\treturn [state, mode, loaded];"
		);
		expect(lint(code)).toEqual([]);
	});

	it("leaves reads off a value the rule does not follow alone", () => {
		const code =
			"const other = { a: 1 };\nconst key = 'a';\nconst a = other[key];\nconst b = Reflect.get(other, key);\nconst c = JSON.stringify(other);\n" +
			"const { a: d } = other;\nconst e = { ...other };\nconst f = Object.values(other);\nexport { a, b, c, d, e, f };\n";
		expect(lint(code)).toEqual([]);
	});

	it("does not exempt a function by its name", () => {
		const code = "function readMember(node, key) {\n\treturn node.____slothletInternal.impl[key]; // read\n}\nexport { readMember };\n";
		expect(lint(code, `${LAYER}traps.mjs`)).toContain(lineOf(code));
	});

	it("leaves a line alone when a reviewed entry of its file matches it", () => {
		let matched = 0;
		for (const [file, entries] of Object.entries(ALLOWED)) {
			const source = fs.readFileSync(path.join(LAYER, file), "utf8");
			const reported = new Set(lint(source, `${LAYER}${file}`));
			source.split("\n").forEach((line, index) => {
				if (entries.some((entry) => entry.line.test(line.trim()))) {
					matched++;
					expect(reported.has(index + 1)).toBe(false);
				}
			});
		}
		expect(matched).toBeGreaterThan(0);
	});

	it("exempts the body of readMember through a standing reviewed entry", () => {
		const holders = FILES.filter((file) => /\b(?:function|const)\s+readMember\b/.test(fs.readFileSync(path.join(LAYER, file), "utf8")));
		expect(holders.length).toBe(1);
		const [file] = holders;
		const source = fs.readFileSync(path.join(LAYER, file), "utf8");
		const lines = source.split("\n");
		const start = lines.findIndex((line) => /\b(?:function|const)\s+readMember\b/.test(line));
		expect(start).toBeGreaterThanOrEqual(0);
		const entries = ALLOWED[file] ?? [];
		expect(entries.some((entry) => /readMember/.test(entry.why))).toBe(true);
		const reported = new Set(lint(source, `${LAYER}${file}`));
		const bodyReads = lines
			.map((line, index) => ({ line: line.trim(), at: index + 1 }))
			.filter(({ at, line }) => at > start && at <= start + 60 && line.includes("____slothletInternal.impl"));
		expect(bodyReads.length).toBeGreaterThan(0);
		for (const { at, line } of bodyReads) {
			if (entries.some((entry) => entry.line.test(line))) expect(reported.has(at)).toBe(false);
		}
	});

	it("reports a comment that turns the rule off, and the read under it", () => {
		const code = inLayer(
			"\t\tconst impl = wrapper.____slothletInternal.impl;\n\t\t// eslint-disable-next-line slothlet/read-member -- the value is plain\n\t\tconst value = impl[key];"
		);
		const lines = lint(code);
		expect(lines).toContain(lineOf(code, "// eslint-disable-next-line"));
	});

	it("reports a comment that turns every rule off", () => {
		const code = inLayer(
			"\t\tconst impl = wrapper.____slothletInternal.impl;\n\t\t// eslint-disable-next-line\n\t\tconst value = impl[key];"
		);
		expect(lint(code)).toContain(lineOf(code, "// eslint-disable-next-line"));
	});
});

describe("slothlet/read-member > the list the rule reads", () => {
	it("covers the files that decide reads of a node's members", () => {
		expect([...FILES].sort()).toEqual(
			["nodes.mjs", "root.mjs", "rules.mjs", "run.mjs", "runtime-bridge.mjs", "traps.mjs", "views.mjs", "waiting.mjs"].sort()
		);
		for (const file of FILES) expect(fs.existsSync(path.join(LAYER, file))).toBe(true);
	});

	it("names every reviewed line with its file and the reason it is not a read of a value node's member", () => {
		for (const [file, entries] of Object.entries(ALLOWED)) {
			expect(FILES).toContain(file);
			for (const entry of entries) {
				expect(entry.line).toBeInstanceOf(RegExp);
				expect(typeof entry.why).toBe("string");
				expect(entry.why.trim().length).toBeGreaterThan(0);
			}
		}
	});
});

describe("slothlet/read-member > the project's lint config", () => {
	it("turns the rule on, as an error, for each file it covers", async () => {
		const eslint = new ESLint({ cwd: process.cwd(), overrideConfigFile: ".configs/eslint.config.mjs" });
		for (const file of FILES) {
			const config = await eslint.calculateConfigForFile(path.join(LAYER, file));
			const setting = config.rules["slothlet/read-member"];
			expect(Array.isArray(setting) ? setting[0] : setting).toBe(2);
		}
	}, 60000);
});

describe("slothlet/read-member > the walk's four plain reads", () => {
	it("reports each of the four, with no reviewed line named", async () => {
		const source = fs.readFileSync("tests/vitests/fixtures/read-member-lint/walk-sites.mjs", "utf8");
		const tags = ["waiting.mjs:1031", "waiting.mjs:1056", "waiting.mjs:1065", "waiting.mjs:1095"];
		const lines = lint(source, "tests/vitests/fixtures/read-member-lint/walk-sites.mjs");
		for (const tag of tags) {
			const at = source.split("\n").findIndex((line) => line.includes(`// ${tag}`)) + 1;
			expect(at).toBeGreaterThan(0);
			expect(lines).toContain(at);
		}
	});
});

describe("slothlet/read-member > the files themselves", () => {
	it("finds nothing in the files the rule covers, with every inline directive ignored", async () => {
		const eslint = new ESLint({
			cwd: process.cwd(),
			overrideConfigFile: true,
			overrideConfig: [{ linterOptions: { noInlineConfig: true } }, ...CONFIG.map((entry) => ({ ...entry, files: [`${LAYER}*.mjs`] }))]
		});
		const results = await eslint.lintFiles(FILES.map((file) => path.join(LAYER, file)));
		const problems = results.flatMap((result) =>
			result.messages.map((message) => `${path.relative(process.cwd(), result.filePath)}:${message.line} ${message.message}`)
		);
		expect(problems).toEqual([]);
	}, 300000);
});
