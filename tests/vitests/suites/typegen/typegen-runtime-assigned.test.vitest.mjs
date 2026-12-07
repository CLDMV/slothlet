/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/typegen/typegen-runtime-assigned.test.vitest.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T07:22:10-08:00 (1796570530)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Types for a member a module assigns onto its exported object at runtime (#975).
 *
 * @description
 * A member a module adds to one of its exported objects after the object literal that declares it is
 * reachable through the export but is not part of its declared type — TypeScript does not expand a
 * `const` object binding with later property assignments, so the export's `typeof import(…)` reference
 * does not describe it. The generated declaration carries the member anyway, typed from the value it
 * holds: a primitive widens to its language type, a plain object renders from its members, and a value
 * that carries no type of its own (a function) is `unknown` with a note. A member only mentioned in a
 * comment or a string is not one, and stays covered by the export's reference; a CommonJS module's
 * `module.exports.b = 2` IS part of the declared type (TypeScript expands it) and stays covered too.
 * @module tests/vitests/suites/typegen/typegen-runtime-assigned
 */

import path from "node:path";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { describe, it, expect, afterAll, vi } from "vitest";
import ts from "typescript";
import slothlet from "@cldmv/slothlet";
import { generate } from "@cldmv/slothlet/typegen";
import { generateTypes as generateFromInstance } from "#processors/type-generator";
import { isRuntimeAssigned } from "#processors/type-runtime-assignments";
import { makeTestTmpDir } from "../../setup/test-fixtures-tmp.mjs";

const FIXTURE = path.resolve("api_tests/api_test_typegen_runtime_assigned");

const roots = [];

afterAll(async () => {
	await Promise.allSettled(roots.map((root) => rm(root, { recursive: true, force: true })));
});

// Each compile builds a full TypeScript program over slothlet's own declarations with lib checking on
// (the generated file is itself a .d.mts, so skipLibCheck would skip exactly what is under test).
vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

/**
 * Compile files and return every diagnostic outside `node_modules`, formatted.
 * @param {string[]} files - Root files of the program.
 * @param {"nodenext"|"bundler"} resolution - Module resolution strategy.
 * @returns {string[]} Formatted diagnostics (empty = the program type-checks).
 */
function compile(files, resolution) {
	const nodeNext = resolution === "nodenext";
	const program = ts.createProgram(files, {
		noEmit: true,
		strict: true,
		allowJs: true,
		skipLibCheck: false,
		target: ts.ScriptTarget.ES2022,
		module: nodeNext ? ts.ModuleKind.NodeNext : ts.ModuleKind.ESNext,
		moduleResolution: nodeNext ? ts.ModuleResolutionKind.NodeNext : ts.ModuleResolutionKind.Bundler,
		// Resolve @cldmv/slothlet(/runtime) to this checkout's own declarations (types/src/…).
		customConditions: ["slothlet-dev"],
		types: ["node"]
	});
	return ts
		.getPreEmitDiagnostics(program)
		.filter((d) => !d.file || !d.file.fileName.includes(`${path.sep}node_modules${path.sep}`))
		.map((d) => {
			const text = ts.flattenDiagnosticMessageText(d.messageText, "\n");
			if (!d.file || d.start === undefined) return text;
			const { line } = d.file.getLineAndCharacterOfPosition(d.start);
			return `${path.basename(d.file.fileName)}:${line + 1} ${text}`;
		});
}

/** A TypeScript probe reading every runtime-assigned member through `self`. */
const TS_PROBE = `import { self } from "@cldmv/slothlet/runtime";

export function useSelf() {
	const a: number = self.conf.settings.a;
	const b: number = self.conf.settings.b;
	const deep: number = self.conf.settings.extra.deep;
	const handled: unknown = self.conf.settings.handle;
	const counted: number = self.counts.b;
	const flag: boolean = self.conf.mixed.flag;
	const nothing: undefined = self.conf.mixed.nothing;
	const absent: null = self.conf.mixed.absent;
	const big: bigint = self.conf.mixed.big;
	const mark: symbol = self.conf.mixed.mark;
	const bareX: number = self.conf.mixed.bare.x;
	// @ts-expect-error runtime-assigned member: wrong type
	const wrong: string = self.conf.settings.b;
	// @ts-expect-error runtime-assigned member: wrong type
	const wrongDeep: string = self.conf.settings.extra.deep;
	// @ts-expect-error runtime-assigned member: wrong type
	const wrongFlag: string = self.conf.mixed.flag;
	// @ts-expect-error no such member
	self.conf.settings.nope;
	return { a, b, deep, handled, counted, flag, nothing, absent, big, mark, bareX, wrong, wrongDeep, wrongFlag };
}
`;

describe("typegen > a member assigned onto its export at runtime (#975)", () => {
	it("carries the member, typed from the value it holds", async () => {
		const tmp = await makeTestTmpDir("typegen-runtime-assigned");
		roots.push(tmp);
		const output = path.join(tmp, "types", "api.d.mts");
		const { content } = await generate({ base: FIXTURE, output, name: "RuntimeApi" });
		const spec = (file) => JSON.stringify(path.relative(path.dirname(output), path.join(FIXTURE, file)).split(path.sep).join("/"));

		// The literal member stays covered by the export's own reference; the assigned ones are added to it.
		expect(content).toContain(`settings: Omit<typeof import(${spec("conf.mjs")})["settings"], "b" | "extra" | "list" | "handle"> & {`);
		expect(content).toContain("\t\tb: number;");
		expect(content).toContain("extra: {\n\t\t\t\tdeep: number;\n\t\t\t};");
		expect(content).toContain("list: (number | string)[];");
		expect(content).toContain("handle: unknown;");
		expect(content).toContain(
			"Assigned onto the export at runtime: not part of its declared type, and its value carries no type of its own."
		);
		// The literal member is not repeated, and the export's JSDoc is still carried.
		expect(content).toContain("/** The settings. */");
		expect(content).not.toMatch(/^\t\ta: number;$/m);

		// A member only mentioned in a comment or a string is not a runtime assignment: `plain` stays
		// covered by its reference alone.
		expect(content).toContain(`plain: typeof import(${spec("conf.mjs")})["plain"];`);

		// Every value shape the runtime walk types, typed from the value itself; the literal `start`
		// stays covered and is not repeated.
		expect(content).toContain("\t\tflag: boolean;");
		expect(content).toContain("\t\tnothing: undefined;");
		expect(content).toContain("\t\tabsent: null;");
		expect(content).toContain("\t\tbig: bigint;");
		expect(content).toContain("\t\tmark: symbol;");
		expect(content).toContain("matrix: (number | number[])[];");
		expect(content).toContain("bare: {\n\t\t\t\tx: number;\n\t\t\t};");
		// A plain object holding itself: the walk's cycle guard bails, and the member is still carried.
		expect(content).toContain("selfish:");
		expect(content).not.toMatch(/^\t\tstart: number;$/m);

		// CommonJS: the member its source assigns onto `module.exports` IS part of the declared type, so
		// the export keeps its plain reference.
		expect(content).toContain(`counts: typeof import(${spec("counts.cjs")});`);

		// A function binding's expando member is typed by TypeScript itself, and an annotated
		// declaration's type is final: both keep their plain reference end to end.
		expect(content).toContain(`build: typeof import(${spec("build.mjs")})["build"];`);
		expect(content).toContain(`rate: typeof import(${spec("rate.mjs")})["rate"];`);
	});

	it("leaves a member the leaf never assigned unknown, even one the host added", async () => {
		const tmp = await makeTestTmpDir("typegen-runtime-assigned-host");
		roots.push(tmp);
		const output = path.join(tmp, "types", "host.d.mts");
		const api = await slothlet({ base: FIXTURE, mode: "eager", typescript: { mode: "fast" }, silent: true });
		try {
			// A member the host adds after load: the leaf's source never assigned it, so the scan cannot
			// judge it — and the judgement must not borrow the parent's export for the member's type
			// either, which would emit an indexed access TypeScript cannot resolve.
			api.conf.settings.mut = null;
			api.conf.settings.undef = undefined;
			const { output: content } = await generateFromInstance(api, { output, interfaceName: "HostApi" });
			expect(content).toContain("\t\tmut: unknown;");
			expect(content).toContain("\t\tundef: unknown;");
			expect(content).not.toContain('["settings"]["mut"]');
			expect(content).not.toContain('["settings"]["undef"]');
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("records the assignment forms the source scan covers", async () => {
		const root = await makeTestTmpDir("typegen-runtime-assigned-scan");
		roots.push(root);
		await mkdir(root, { recursive: true });
		const leaf = path.join(root, "leaf.mjs");
		const ownership = { isCommonJSModule: (file) => file.endsWith(".cjs") };
		const scan = async (source) => {
			await writeFile(leaf, source, "utf8");
			const cache = new Map();
			return (exportPath) => isRuntimeAssigned({ filePath: leaf, exportPath }, cache, ownership);
		};
		const assigned = async (source) => (await scan(source))(["settings", "b"]);

		// The dot form, both bracket quote forms, and the compound assignments.
		expect(await assigned("export const settings = { a: 1 };\nsettings.b = 2;\n")).toBe(true);
		expect(await assigned('export const settings = { a: 1 };\nsettings["b"] = 2;\n')).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings['b'] = 2;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b += 1;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b -= 1;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b *= 2;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b /= 2;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b %= 2;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b **= 2;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b &= 1;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b |= 1;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b ^= 1;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b <<= 1;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b >>= 1;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b >>>= 1;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b &&= true;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b ||= true;\n")).toBe(true);
		expect(await assigned("export const settings = { a: 1 };\nsettings.b ??= 2;\n")).toBe(true);
		// An object literal re-exported under another name, and through `export default`.
		const aliased = await scan("const settings = { a: 1 };\nexport { settings as conf };\nsettings.b = 2;\n");
		expect(aliased(["conf", "b"])).toBe(true);
		expect(aliased(["settings", "b"])).toBe(false);
		expect((await scan("const settings = { a: 1 };\nexport default settings;\nsettings.b = 2;\n"))(["default", "b"])).toBe(true);
		// An `export let` binding, and an `Object.freeze({ … })` initializer.
		expect(await assigned("export let settings = { a: 1 };\nsettings.b = 2;\n")).toBe(true);
		expect(await assigned("export const settings = Object.freeze({ a: 1 });\nsettings.b = 2;\n")).toBe(true);
		// An assignment inside a template literal's interpolation is one like any other.
		expect(await assigned("export const settings = { a: 1 };\nconst t = `${settings.b = 2}`;\n")).toBe(true);
		// A function binding's later members are expandos TypeScript itself types: not recorded.
		expect((await scan("export const settings = () => {};\nsettings.b = 2;\n"))(["settings", "b"])).toBe(false);
		// An annotated export's declared type is final: not recorded.
		expect((await scan("export const settings: { a: number } = { a: 1 };\nsettings.b = 2;\n"))(["settings", "b"])).toBe(false);
		// Not assignments: a comparison, a comment, a string, a template's own text, a regex literal.
		expect(await assigned("export const settings = { a: 1 };\nif (settings.b === 2) {}\n")).toBe(false);
		expect(await assigned("export const settings = { a: 1 };\n// settings.b = 2\n")).toBe(false);
		expect(await assigned('export const settings = { a: 1 };\nconst s = "settings.b = 2";\n')).toBe(false);
		expect(await assigned("export const settings = { a: 1 };\nconst t = `settings.b = 2`;\n")).toBe(false);
		expect(await assigned("export const settings = { a: 1 };\nconst re = /settings\\.b = 2/;\n")).toBe(false);
		// A CommonJS leaf is never runtime-assigned: TypeScript expands `module.exports` itself.
		expect(
			isRuntimeAssigned({ filePath: path.join(root, "leaf.cjs"), exportPath: ["settings", "b"] }, new Map(), {
				isCommonJSModule: () => true
			})
		).toBe(false);
		// Origins that name no member of an export: no path, a top-level export, an unreadable file.
		expect(isRuntimeAssigned({ filePath: leaf, exportPath: null }, new Map(), { isCommonJSModule: () => false })).toBe(false);
		expect(isRuntimeAssigned({ filePath: leaf, exportPath: ["settings"] }, new Map(), { isCommonJSModule: () => false })).toBe(false);
		expect(
			isRuntimeAssigned({ filePath: path.join(root, "gone.mjs"), exportPath: ["settings", "b"] }, new Map(), {
				isCommonJSModule: () => false
			})
		).toBe(false);
	});

	for (const resolution of ["nodenext", "bundler"]) {
		it(`types the assigned members under ${resolution} resolution`, async () => {
			const tmp = await makeTestTmpDir("typegen-runtime-assigned");
			roots.push(tmp);
			const output = path.join(tmp, "types", "api.d.mts");
			await generate({ base: FIXTURE, output, name: "RuntimeApi" });
			const probe = path.join(tmp, "probe.mts");
			await writeFile(probe, TS_PROBE, "utf8");

			expect(compile([output, probe], resolution)).toEqual([]);
			// Control: without the generated declaration `self` is the bare anchor, so the same probe
			// fails — the zero above is the declaration's doing, not an `any` letting everything through.
			expect(compile([probe], resolution).length).toBeGreaterThan(0);
		});
	}
});
