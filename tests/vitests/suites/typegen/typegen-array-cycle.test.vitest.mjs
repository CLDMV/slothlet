/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/typegen/typegen-array-cycle.test.vitest.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:00:00-08:00 (1796544000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An array that contains itself must not overflow the type walk (#1169).
 *
 * @description
 * A leaf's exported object holds an array whose element is the array itself. The type walk reaches the
 * array again through a fresh wrapper at every level — each level's read of the element builds a new
 * wrapper, so a guard keyed on wrapper identity never matches — and both the walk and the wrapper's
 * apiPath getter chain (`unified-wrapper.mjs`'s position-following getter) overflowed with `RangeError:
 * Maximum call stack size exceeded`. The walk's cycle guard keys on the value a wrapper fronts as well
 * as on the wrapper, so the self-array is recognized the second time it is reached and the declaration
 * is produced: the declared member keeps its export's reference, and a self-array assigned at runtime
 * is `unknown[]`. An acyclic array is unaffected.
 * @module tests/vitests/suites/typegen/typegen-array-cycle
 */

import path from "node:path";
import { rm, writeFile } from "node:fs/promises";
import { describe, it, expect, afterAll, vi } from "vitest";
import ts from "typescript";
import slothlet from "@cldmv/slothlet";
import { generate } from "@cldmv/slothlet/typegen";
import { generateTypes as generateFromInstance } from "#processors/type-generator";
import { makeTestTmpDir } from "../../setup/test-fixtures-tmp.mjs";

const FIXTURE = path.resolve("api_tests/api_test_typegen_array_cycle");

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

describe("typegen > an array that contains itself (#1169)", () => {
	it("produces the declaration on the source scan, with the cycle member covered by its reference", async () => {
		const tmp = await makeTestTmpDir("typegen-array-cycle");
		roots.push(tmp);
		const output = path.join(tmp, "types", "api.d.mts");
		const { content } = await generate({ base: FIXTURE, output, name: "CycleApi" });
		const spec = (file) => JSON.stringify(path.relative(path.dirname(output), path.join(FIXTURE, file)).split(path.sep).join("/"));

		// The declared self-array is part of its export's literal type, so the export keeps its plain
		// reference and the walk's descent into it changes nothing about the member.
		expect(content).toContain(`loop: typeof import(${spec("loop.mjs")})["loop"];`);
		// A self-array assigned onto the export at runtime is typed by the walk's array branch: the cycle
		// bails and the member is `unknown[]`.
		expect(content).toContain("extra: unknown[];");
		// The acyclic control: an array without a cycle keeps its plain reference too.
		expect(content).toContain(`plain: typeof import(${spec("plain.mjs")})["plain"];`);
	});

	it("produces the declaration from a composed instance", async () => {
		const tmp = await makeTestTmpDir("typegen-array-cycle-live");
		roots.push(tmp);
		const output = path.join(tmp, "types", "live.d.mts");
		const api = await slothlet({ base: FIXTURE, mode: "eager", typescript: { mode: "fast" }, silent: true });
		try {
			const { output: content } = await generateFromInstance(api, { output, interfaceName: "LiveApi" });
			const spec = (file) => JSON.stringify(path.relative(path.dirname(output), path.join(FIXTURE, file)).split(path.sep).join("/"));
			expect(content).toContain(`loop: typeof import(${spec("loop.mjs")})["loop"];`);
			expect(content).toContain("extra: unknown[];");
			expect(content).toContain(`plain: typeof import(${spec("plain.mjs")})["plain"];`);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	for (const resolution of ["nodenext", "bundler"]) {
		it(`the generated declaration type-checks under ${resolution} resolution`, async () => {
			const tmp = await makeTestTmpDir("typegen-array-cycle");
			roots.push(tmp);
			const output = path.join(tmp, "types", "api.d.mts");
			await generate({ base: FIXTURE, output, name: "CycleApi" });
			// The reference the cycle member keeps must resolve end to end, and a probe reading it through
			// `self` must type as the export's own declared shape.
			const probe = path.join(tmp, "probe.mts");
			await writeFile(
				probe,
				`import { self } from "@cldmv/slothlet/runtime";\n\nexport function useSelf() {\n\tconst items = self.loop.items;\n\tconst extra: unknown[] = self.conf.extra;\n\treturn { items, extra };\n}\n`,
				"utf8"
			);
			expect(compile([output, probe], resolution)).toEqual([]);
		});
	}
});
