/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1756_framework_files_pinned/run.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T01:11:33-08:00 (1797844293)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Run by `framework-files-pinned` in a plain Node process (no vitest), one scenario at a time: a copy of
 * the package is made, two instances of a fixture are built on it (one with the permission system on, one with it off),
 * the copy's own files are then changed the way the scenario says, and what the first calls answer and what the walk
 * makes of the frames at `lib/handlers/api-manager.mjs` is printed as one JSON line (#1756). Nothing here runs against
 * the repository's own files: the package the child loads is the copy, and every change lands in the copy.
 *
 * The scenarios:
 *
 * - `base` — nothing changes. The untouched copy's answers are the ones every other scenario has to answer as.
 * - `comment` — a comment is appended to each file under the loaded tree's `lib/` folder after the instances were
 *   built, as an `npm update`, a deploy or an edit over a running server does.
 * - `moved` — the loaded tree's folder is moved away after the instances were built.
 * - `forged` — a different source is written over `lib/handlers/api-manager.mjs` after the instances were built, and
 *   the walk's decision for code compiled from that written source under the file's name is read as well.
 * - `list` — nothing changes, and the list of hashes the loaded tree holds (`lib/helpers/framework-hashes.mjs`) is read
 *   against the files of that tree: every `.mjs` file but the list's own is in it with the hash of its bytes, and the
 *   list names nothing else.
 * - `hook` — a transforming load hook is registered before the package is imported, so the source every file of
 *   slothlet's own runs as was changed on its way in; nothing on disk changes.
 *
 * @module api_test_1756_framework_files_pinned.run
 */
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { pathToFileURL, fileURLToPath } from "node:url";

const SCENARIOS = ["base", "comment", "moved", "forged", "hook", "list"];
const scenario = SCENARIOS.includes(process.argv[2]) ? process.argv[2] : "base";
const BUILD = process.env.SLOTHLET_ROW_BUILD === "dist" ? "dist" : "src";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(HERE, "../..");

/** The source the foreign probe compiles under `lib/handlers/api-manager.mjs`'s name: no file of slothlet's holds it. */
const PROBE_SRC = "(function probeUnderFrameworkName (captureFrames, record) { return record(captureFrames(24)); })";

/** The source the forged scenario writes over `lib/handlers/api-manager.mjs`, and compiles under its name. */
const FORGED_SRC = "(function forgedOverFrameworkFile (captureFrames, record) { return record(captureFrames(24)); })";

/**
 * Print the line's result as one JSON line the suite reads.
 * @param {string} name - The line's name.
 * @param {unknown} value - The result.
 * @returns {void}
 */
const say = (name, value) => process.stdout.write(`${name} ${JSON.stringify(value)}\n`);

/**
 * Run one step, recording what it threw as its result instead of ending the run.
 * @param {string} name - The step's key in the line.
 * @param {function(): Promise<*>|*} run - The step.
 * @returns {Promise<*>} What the step answered.
 */
async function step(name, run) {
	try {
		return await run();
	} catch (error) {
		return { error: error?.code ?? String(error?.message ?? error) };
	}
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "slothlet-framework-files-"));
try {
	const copy = path.join(tmp, "node_modules", "@cldmv", "slothlet");
	fs.mkdirSync(copy, { recursive: true });
	for (const name of ["package.json", "index.mjs", "index.cjs"]) fs.copyFileSync(path.join(PACKAGE_ROOT, name), path.join(copy, name));
	if (fs.existsSync(path.join(PACKAGE_ROOT, "src"))) fs.cpSync(path.join(PACKAGE_ROOT, "src"), path.join(copy, "src"), { recursive: true });
	if (fs.existsSync(path.join(PACKAGE_ROOT, "dist")))
		fs.cpSync(path.join(PACKAGE_ROOT, "dist"), path.join(copy, "dist"), { recursive: true });
	fs.cpSync(path.join(HERE, "api"), path.join(tmp, "api"), { recursive: true });

	const hookPath = path.join(tmp, "hook.mjs");
	if (scenario === "hook") {
		// The hook transforms every file of slothlet's own on its way in, the way a transforming loader does: the
		// source the running code was compiled from is then not the source on disk, and nothing on disk changes.
		fs.writeFileSync(
			hookPath,
			[
				`const OWN = ${JSON.stringify(`${copy}/${BUILD}/`)};`,
				"export async function load(url, context, nextLoad) {",
				"	const loaded = await nextLoad(url, context);",
				"	if (loaded.source == null) return loaded;",
				'	const file = url.startsWith("file:") ? new URL(url).pathname : url;',
				'	if (!file.startsWith(OWN) || !file.endsWith(".mjs")) return loaded;',
				'	return { ...loaded, format: "module", source: `${loaded.source.toString("utf8")}\\n// transformed by the test\'s load hook\\n` };',
				"}",
				""
			].join("\n")
		);
		const moduleBuiltins = process.getBuiltinModule("node:module");
		moduleBuiltins.register(pathToFileURL(hookPath));
	}

	// The vm function the walk probes compile through, held before any instance with permissions loads: the probes
	// read the walk's decision with the permission system out of the way, as an instance with it off sees it.
	const rawRunInThisContext = process.getBuiltinModule("node:vm").runInThisContext;

	const walk = await import(pathToFileURL(path.join(copy, BUILD, "lib/handlers/frame-placement.mjs")).href);
	const apiManager = path.join(copy, BUILD, "lib/handlers/api-manager.mjs");
	const apiManagerPath = walk.toComparablePath(apiManager);

	const slothlet = (await import(pathToFileURL(path.join(copy, "index.mjs")).href)).default;
	const RULES = [
		{ caller: "a.**", target: "b.**", effect: "allow" },
		{ caller: "a.**", target: "c.**", effect: "allow" },
		{ caller: "b.**", target: "c.**", effect: "allow" }
	];
	// The instances are built before anything changes, as a server running is before an update or a deploy lands.
	const apiWalk = await slothlet({ base: path.join(tmp, "api"), silent: true, mode: "eager" });
	const apiOn = await slothlet({
		base: path.join(tmp, "api"),
		silent: true,
		mode: "eager",
		permissions: { policy: "deny", rules: RULES }
	});

	if (scenario === "comment") {
		// A comment appended to each JavaScript file under the loaded tree's `lib/` folder: an edit, an `npm update`
		// or a deploy over a running server, none of which slothlet may read as its own code's hashes.
		const appendComment = (folder) => {
			for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
				const at = path.join(folder, entry.name);
				if (entry.isDirectory()) appendComment(at);
				else if (entry.isFile() && (entry.name.endsWith(".mjs") || entry.name.endsWith(".cjs")))
					fs.appendFileSync(at, "\n// changed after slothlet loaded\n");
			}
		};
		appendComment(path.join(copy, BUILD, "lib"));
	} else if (scenario === "moved") {
		fs.renameSync(path.join(copy, BUILD), path.join(copy, `${BUILD}-moved`));
	} else if (scenario === "forged") {
		fs.writeFileSync(apiManager, FORGED_SRC);
	}

	/**
	 * What the walk makes of a frame at the api manager's file, read inside a compile under its name.
	 * @param {string} source - The source compiled under the file's name.
	 * @returns {object} The decision: whether the frame is found, and whether the full and the lean walks read it as
	 *   evaluated code.
	 */
	const probeDecision = (source) => {
		const compiled = rawRunInThisContext(source, { filename: apiManager });
		return compiled(walk.runtime_captureFrames, (capture) => {
			const full = [...capture];
			const lean = [...capture.lean()];
			const frame = full.find((candidate) => candidate.path === apiManagerPath);
			const leanFrame = lean.find((candidate) => candidate.path === apiManagerPath);
			return {
				found: frame !== undefined,
				evaluated: frame ? frame.evaluated === true : null,
				shorthand: leanFrame !== undefined && leanFrame.evaluated === undefined
			};
		});
	};

	const out = {};
	out.foreignProbe = await step("foreignProbe", () => probeDecision(PROBE_SRC));
	if (scenario === "forged") out.forgeProbe = await step("forgeProbe", () => probeDecision(FORGED_SRC));

	if (scenario === "list") {
		out.list = await step("list", async () => {
			const list = (await import(pathToFileURL(path.join(copy, BUILD, "lib/helpers/framework-hashes.mjs")).href)).default;
			const crypto = process.getBuiltinModule("node:crypto");
			const files = [];
			const collect = (folder, prefix) => {
				for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
					if (entry.isDirectory()) collect(path.join(folder, entry.name), `${prefix}${entry.name}/`);
					else if (entry.isFile() && entry.name.endsWith(".mjs")) files.push(`${prefix}${entry.name}`);
				}
			};
			collect(path.join(copy, BUILD), "");
			const own = "lib/helpers/framework-hashes.mjs";
			const missing = [];
			const wrong = [];
			for (const file of files) {
				if (file === own) continue;
				const hashes = list.get(file);
				if (hashes === undefined) missing.push(file);
				else if (
					!hashes.includes(
						crypto
							.createHash("sha256")
							.update(fs.readFileSync(path.join(copy, BUILD, file)))
							.digest("hex")
					)
				)
					wrong.push(file);
			}
			const extra = [...list.keys()].filter((file) => !files.includes(file));
			const lazy = {};
			for (const file of ["lib/processors/typescript.mjs", "lib/helpers/module-discovery.mjs", "lib/handlers/api-manager.mjs"])
				if (files.includes(file)) lazy[file] = list.has(file);
			return { missing, wrong, extra, listsItself: list.has(own), lazy, files: files.length > 100 };
		});
	}

	// The frames of slothlet's own on the stack while the api manager adds a leaf: still passed over, whichever way
	// the disk went after the instances were built.
	out.ownFrames = await step("ownFrames", async () => {
		const read = await apiWalk.ns.probe(() => {
			const capture = walk.runtime_captureFrames(24);
			const full = [...capture];
			const lean = [...capture.lean()];
			const frame = full.find((candidate) => candidate.path === apiManagerPath);
			const leanFrame = lean.find((candidate) => candidate.path === apiManagerPath);
			return {
				found: frame !== undefined,
				evaluated: frame ? frame.evaluated === true : null,
				shorthand: leanFrame !== undefined && leanFrame.evaluated === undefined
			};
		});
		return read.add ?? read;
	});

	// The first calls the instance with the permission system on answers, made after the change: the untouched copy
	// answers "c" for both, and so does a copy whose files changed after it was built.
	out.plain = await step("plain", async () => {
		try {
			return { ok: true, value: await apiOn.a.plain() };
		} catch (error) {
			return { ok: false, code: error?.code ?? String(error?.message ?? error), caller: error?.details?.caller ?? null };
		}
	});
	out.go = await step("go", async () => {
		try {
			return { ok: true, value: await apiOn.a.go() };
		} catch (error) {
			return { ok: false, code: error?.code ?? String(error?.message ?? error), caller: error?.details?.caller ?? null };
		}
	});

	try {
		await apiOn.slothlet.shutdown();
	} catch {
		// An instance that does not shut down cleanly says nothing about the row's answers.
	}
	try {
		await apiWalk.slothlet.shutdown();
	} catch {
		// As above.
	}
	say("FRAMEWORK-FILES", { scenario, build: BUILD, ...out });
} finally {
	fs.rmSync(tmp, { recursive: true, force: true });
}
