/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/captured-intrinsics-tier1-lint.test.vitest.mjs
 *	@Date: 2026-11-30T22:15:41-08:00 (1796105741)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:33:30-08:00 (1796106810)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The lint rule `slothlet/captured-intrinsics` reports a load-time read off a brand-family host outside the
 * files that capture through the registry (`helpers/intrinsics`, `unified-wrapper/values`, `helpers/builtins-registry`):
 * a property read off the global (`globalThis.Uint8Array`), a descriptor read, and destructuring. Such a read made
 * while the registry's wrappers are installed takes a wrapper, not the language's function.
 */

import { describe, it, expect } from "vitest";
import { Linter } from "eslint";
import globals from "globals";
import capturedIntrinsics from "../../../../tools/ci/eslint-captured-intrinsics.mjs";

const CONFIG = [
	{
		files: ["**/*.mjs"],
		languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: { ...globals.node, ...globals.browser } },
		plugins: { slothlet: capturedIntrinsics },
		rules: { "slothlet/captured-intrinsics": "error" }
	}
];

/**
 * Lint one snippet with the rule alone.
 * @param {string} code - The module's source.
 * @param {string} [file="src/lib/x.mjs"] - The file it is linted as.
 * @returns {string[]} The rule's messages, each prefixed with its line.
 */
function lint(code, file = "src/lib/x.mjs") {
	return new Linter({ configType: "flat" })
		.verify(code, CONFIG, file)
		.filter((m) => m.ruleId === "slothlet/captured-intrinsics")
		.map((m) => `${m.line}: ${m.message}`);
}

const IMPORT = 'import { Reflect, Map, Date, Objects } from "#helpers/intrinsics";\n';

describe("slothlet/captured-intrinsics > brand-family hosts", () => {
	it.each([
		["a global binding", "const U8 = globalThis.Uint8Array;\n", "globalThis.Uint8Array"],
		["a constructor's member", "const now = globalThis.Date.now;\n", "globalThis.Date"],
		["a prototype member", "const get = globalThis.Map.prototype.get;\n", "globalThis.Map"],
		["Object.prototype", "const tag = globalThis.Object.prototype.toString;\n", "globalThis.Object"],
		["a computed key", 'const DV = globalThis["DataView"];\n', "DataView"],
		["destructuring the global", "const { Date: D, Int8Array } = globalThis;\n", "Date"],
		["destructuring the global by assignment", "let D;\n({ Date: D } = globalThis);\n", "Date"],
		[
			"a descriptor read off the global",
			IMPORT + 'const d = Reflect.getOwnPropertyDescriptor(globalThis, "Float64Array");\n',
			"Float64Array"
		],
		["a descriptor read through Objects", IMPORT + 'const d = Objects.getOwnPropertyDescriptor(globalThis, "Date");\n', "Date"],
		["destructuring a captured prototype", IMPORT + "const { get } = Map.prototype;\n", "Map.prototype"],
		["destructuring a captured constructor", IMPORT + "const { now } = Date;\n", "Date"]
	])("reports %s", (_name, code, text) => {
		const messages = lint(code);
		expect(messages.length).toBeGreaterThan(0);
		expect(messages.some((message) => message.includes(text))).toBe(true);
	});

	it("leaves writes, reads of other globals and reads made while slothlet runs alone", () => {
		expect(
			lint(
				"const log = globalThis.console;\nconst F = globalThis.Function;\nconst T = globalThis.setTimeout;\n" +
					"export function current() {\n\treturn globalThis.Uint8Array;\n}\n" +
					"export function swap(value) {\n\tglobalThis.Date = value;\n}\n"
			)
		).toEqual([]);
	});

	it.each(["src/lib/helpers/intrinsics.mjs", "src/lib/handlers/unified-wrapper/values.mjs", "src/lib/helpers/builtins-registry.mjs"])(
		"leaves the capture file %s alone",
		(file) => {
			expect(lint("const U8 = globalThis.Uint8Array;\nconst { Date: D } = globalThis;\n", file)).toEqual([]);
		}
	);
});
