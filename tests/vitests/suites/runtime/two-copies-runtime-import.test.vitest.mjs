/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/runtime/two-copies-runtime-import.test.vitest.mjs
 *	@Date: 2026-11-30T21:54:57-08:00 (1796104497)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T01:46:07-08:00 (1796118367)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Two copies of slothlet in one process: each mounts files that import its runtime, and the files of
 * either copy's modules still may not import either copy's own files.
 *
 * @description
 * A child process loads this checkout's slothlet and a second copy of it installed under another folder's
 * `node_modules`, in either order, and builds instances from each (eager and lazy, permissions off and on, async and
 * live runtime). The copy that loaded first builds first, so its slothlet keeps the import hooks for the process and
 * sees the other copy's runtime importing that copy's own files. Each copy's module sits inside that copy's own
 * package, as a package's test fixtures do, and imports the runtime by the package's name; a third module is a
 * package of its own beside the second copy. The second copy's runtime also loads a file from a code folder this
 * checkout does not have. A module's file importing one of slothlet's own files, of its own copy or the other, is
 * refused with `MODULE_INTERNAL_NOT_IMPORTABLE`. A module mounted from the code folder of a package named
 * `@cldmv/slothlet` gets that package's runtime as its own code, which may import none of slothlet's files either.
 *
 * The second copy is this checkout's `package.json`, entry files and `src/` copied into a scratch `node_modules`, so
 * both copies run the code under test and the suite needs no network or published package.
 *
 * @module tests/vitests/suites/runtime/two-copies-runtime-import
 */

import path from "node:path";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const CHECKOUT = process.cwd();
const ROOT = path.join(CHECKOUT, "tmp", "two-copies-runtime-import");
const PROBE = path.join(ROOT, "probe.mjs");
const SECOND = path.join(ROOT, "second", "node_modules", "@cldmv", "slothlet");
const LOOKALIKE = path.join(ROOT, "lookalike", "node_modules", "@cldmv", "slothlet");
const SECOND_HOST = path.join(ROOT, "second");

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

/**
 * The lines of a mounted file: it may greet through the runtime, and it tries importing a file it names.
 * @param {string} label - What the module answers with.
 * @param {boolean} [runtime=true] - Whether the file imports the runtime.
 * @returns {string[]} The file's lines.
 */
function leafLines(label, runtime = true) {
	return [
		...(runtime ? ['import { self, context } from "@cldmv/slothlet/runtime";'] : []),
		"export function hello() {",
		runtime ? `\treturn ${JSON.stringify(label)} + ":" + typeof self + ":" + typeof context;` : `\treturn ${JSON.stringify(label)};`,
		"}",
		"export async function tryImport(url) {",
		"\ttry {",
		"\t\tawait import(url);",
		'\t\treturn "loaded";',
		"\t} catch (error) {",
		"\t\treturn error?.code ?? String(error?.message ?? error);",
		"\t}",
		"}",
		"export async function ownRuntime() {",
		"\ttry {",
		'\t\tawait import("@cldmv/slothlet/runtime");',
		'\t\treturn "loaded";',
		"\t} catch (error) {",
		"\t\treturn error?.code ?? String(error?.message ?? error);",
		"\t}",
		"}"
	];
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const target of [SECOND, LOOKALIKE]) {
		mkdirSync(target, { recursive: true });
		for (const file of ["package.json", "index.mjs", "index.cjs"]) cpSync(path.join(CHECKOUT, file), path.join(target, file));
		cpSync(path.join(CHECKOUT, "src"), path.join(target, "src"), { recursive: true });
	}
	// The second copy's runtime also loads a file of a code folder this checkout does not have, which imports the
	// copy's own files: every folder of a copy's code is that copy's.
	write(path.relative(ROOT, path.join(SECOND, "src", "lib", "extra", "extra.mjs")), [
		'import { Objects } from "#helpers/intrinsics";',
		"export const extra = typeof Objects.freeze;"
	]);
	const secondRuntime = path.join(SECOND, "src", "lib", "runtime", "runtime.mjs");
	writeFileSync(secondRuntime, 'import "../extra/extra.mjs";\n' + readFileSync(secondRuntime, "utf8"));
	// Each copy's module sits in that copy's own package, as a package's own test fixtures do, and imports the runtime by
	// the package's own name.
	write("first-api/greet/greet.mjs", leafLines("first"));
	write(path.relative(ROOT, path.join(SECOND, "fixture", "api", "greet", "greet.mjs")), leafLines("second"));
	// A module of a package of its own, beside the second copy: it imports the second copy's runtime as any package does.
	write("second/package.json", ['{ "name": "second-host", "type": "module" }']);
	write("second/api/greet/greet.mjs", leafLines("second-host"));
	// A module mounted from the code folder of a package named @cldmv/slothlet.
	write(path.relative(ROOT, path.join(LOOKALIKE, "src", "api", "greet", "greet.mjs")), leafLines("lookalike", false));
	write("probe.mjs", [
		'import { pathToFileURL } from "node:url";',
		"const [order, mode, permissions, runtime] = process.argv.slice(2);",
		"const paths = JSON.parse(process.argv[6]);",
		"const loadFirst = () => import('@cldmv/slothlet');",
		"const loadSecond = () => import(pathToFileURL(paths.second + '/index.mjs').href);",
		"const loaded = {};",
		"if (order === 'first') {",
		"\tloaded.first = (await loadFirst()).default;",
		"\tloaded.second = (await loadSecond()).default;",
		"} else {",
		"\tloaded.second = (await loadSecond()).default;",
		"\tloaded.first = (await loadFirst()).default;",
		"}",
		"const config = (base) => ({ base, mode, runtime, silent: true, ...(permissions === 'on' ? { permissions: { mode: 'on', policy: 'allow' } } : {}) });",
		"const result = { built: {}, hello: {}, imports: {}, ownRuntime: {} };",
		"const instances = {};",
		"const builders = { first: loaded.first, second: loaded.second, secondHost: loaded.second, lookalike: loaded.first };",
		"const bases = { first: paths.firstApi, second: paths.secondApi, secondHost: paths.secondHostApi, lookalike: paths.lookalikeApi };",
		"// The copy loaded first builds first, so its slothlet keeps the record and its hooks see every import.",
		"const names = order === 'first' ? ['first', 'lookalike', 'second', 'secondHost'] : ['second', 'secondHost', 'first', 'lookalike'];",
		"for (const name of names) {",
		"\ttry {",
		"\t\tinstances[name] = await builders[name](config(bases[name]));",
		"\t\tresult.built[name] = true;",
		"\t} catch (error) {",
		"\t\tresult.built[name] = error?.code ?? String(error?.message ?? error);",
		"\t\tcontinue;",
		"\t}",
		"\ttry {",
		"\t\tresult.hello[name] = await instances[name].greet.hello();",
		"\t} catch (error) {",
		"\t\tresult.hello[name] = error?.code ?? String(error?.message ?? error);",
		"\t}",
		"}",
		"const internals = {",
		"\tfirst: pathToFileURL(paths.firstInternal).href,",
		"\tsecond: pathToFileURL(paths.secondInternal).href",
		"};",
		"for (const name of Object.keys(instances)) {",
		"\tfor (const target of Object.keys(internals)) {",
		"\t\tresult.imports[name + '->' + target] = await instances[name].greet.tryImport(internals[target]);",
		"\t}",
		"\tresult.ownRuntime[name] = await instances[name].greet.ownRuntime();",
		"}",
		"for (const instance of Object.values(instances)) await instance.shutdown();",
		"process.stdout.write(JSON.stringify(result));"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Run the probe in a child process.
 * @param {"first"|"second"} order - Which copy loads first.
 * @param {"eager"|"lazy"} mode - The instances' mode.
 * @param {"off"|"on"} permissions - Whether the instances run permissions.
 * @param {"async"|"live"} runtime - The instances' runtime.
 * @returns {{built: object, hello: object, imports: object}} What the probe reports.
 */
function probe(order, mode, permissions, runtime) {
	const paths = {
		second: SECOND,
		firstApi: path.join(ROOT, "first-api"),
		secondApi: path.join(SECOND, "fixture", "api"),
		secondHostApi: path.join(SECOND_HOST, "api"),
		lookalikeApi: path.join(LOOKALIKE, "src", "api"),
		firstInternal: path.join(CHECKOUT, "src", "lib", "factories", "context.mjs"),
		secondInternal: path.join(SECOND, "src", "lib", "factories", "context.mjs")
	};
	const result = spawnSync(
		process.execPath,
		["--conditions=slothlet-dev", PROBE, order, mode, permissions, runtime, JSON.stringify(paths)],
		{
			cwd: ROOT,
			encoding: "utf8",
			timeout: 120_000
		}
	);
	if (result.status !== 0) throw new Error(`probe exited ${result.status}: ${result.stderr}`);
	return JSON.parse(result.stdout);
}

const MATRIX = [];
for (const order of ["first", "second"])
	for (const mode of ["eager", "lazy"])
		for (const permissions of ["off", "on"]) for (const runtime of ["async", "live"]) MATRIX.push([order, mode, permissions, runtime]);

describe("Runtime > two copies of slothlet in one process", () => {
	describe.each(MATRIX)("%s copy loaded first, %s, permissions %s, %s runtime", (order, mode, permissions, runtime) => {
		let result;

		beforeAll(() => {
			result = probe(order, mode, permissions, runtime);
		}, 180_000);

		it("builds an instance from each copy, and each mounted file reaches its copy's runtime", () => {
			expect(result.built).toEqual({ first: true, second: true, secondHost: true, lookalike: true });
			const shape = (label) => expect.stringMatching(new RegExp(`^${label}:(function|object):(function|object)$`));
			expect(result.hello).toEqual({
				first: shape("first"),
				second: shape("second"),
				secondHost: shape("second-host"),
				lookalike: "lookalike"
			});
			expect(result.ownRuntime).toEqual({
				first: "loaded",
				second: "loaded",
				secondHost: "loaded",
				lookalike: "MODULE_INTERNAL_NOT_IMPORTABLE"
			});
		});

		it("refuses a module's file importing either copy's own files", () => {
			const refused = {};
			for (const name of ["first", "second", "secondHost", "lookalike"])
				for (const target of ["first", "second"]) refused[`${name}->${target}`] = "MODULE_INTERNAL_NOT_IMPORTABLE";
			expect(result.imports).toEqual(refused);
		});
	});
});
