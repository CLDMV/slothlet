/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1756_framework_files_pinned/run.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T06:31:59-08:00 (1797949919)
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
 * - `edited` — nothing changes, and a file of slothlet's own edited on the disk after the instances were built is
 *   imported late: the load-time check reads the list on disk on that load and refuses the feature the file carries
 *   with `SLOTHLET_UPGRADED_ON_DISK` (#1756, #2111). The scenarios that do not prove the check another way carry the
 *   same probe (`edited` in their line): with the check inert the file loads, and the row's answer is its own.
 * - `hook` — a transforming load hook is registered before the package is imported, so the source every file of
 *   slothlet's own runs as was changed on its way in; nothing on disk changes.
 * - `updated` — the release flow: the entry is imported (the list of hashes loads with it), then every `.mjs` file of
 *   the loaded tree is replaced the way `npm update` or a deploy replaces them and the shipped list is rebuilt from
 *   the replaced bytes, and the first `slothlet()` call happens after, with the permission system on, in every config
 *   the permission rows run (#1756).
 * - `armed` — an instance whose modules include one with no rule of its own whose top level replaces the capturer of
 *   stack frames with one that hands the load-time check a frame at the api manager's file, compiled from a source
 *   nothing lists, and plants the shapes the open decision window used to leave: an accessor on
 *   `Error.prepareStackTrace` whose getter serves a trace of its own, the `Error` constructor swapped for a Proxy
 *   that serves the same, and an `Error` subclass on the global; the host starts a load of a file of slothlet's own
 *   in the same tick the first instance's build starts, and the files of the split that first load now are loaded by
 *   the host, and the compile-under-name probes run inside the trusted leaf's run as the `base` scenario's do. The
 *   decision was made before any module file was imported, so
 *   nothing the leaf plants, and nothing the late loads read, stands it down: the rows read it again after an
 *   instance in every config — eager and lazy, async and live, the permission system none, off, on and disabled —
 *   and after two instances started at once (#1756).
 * - `upgraded` — the release swapped in under a running process: instances across the twelve configs (mode by
 *   runtime by the permission system on, off and disabled) were built before it, and each feature of slothlet's own
 *   that first loads now — the sanitize, i18n, files, typegen and vite entries — refuses with
 *   `SLOTHLET_UPGRADED_ON_DISK`, read once from the list on disk on that load and never on a call path (#1756,
 *   #2111). The calls into the running instances answer as before, a module's import of a late feature is refused as
 *   it was, a file in neither list loads with its own frames read as evaluated code, a faked list on disk can only
 *   cause the refusal and never trust, and a fresh process on the new build answers as its own.
 *
 * @module api_test_1756_framework_files_pinned.run
 */
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { pathToFileURL, fileURLToPath } from "node:url";

const SCENARIOS = [
	"base",
	"comment",
	"moved",
	"forged",
	"hook",
	"hook-except-frame-placement",
	"hook-unified-wrapper",
	"hook-context-async",
	"hook-api-manager",
	"list",
	"edited",
	"updated",
	"armed",
	"upgraded"
];
const scenario = SCENARIOS.includes(process.argv[2]) ? process.argv[2] : "base";
const BUILD = process.env.SLOTHLET_ROW_BUILD === "dist" ? "dist" : "src";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(HERE, "../..");

/** The source the foreign probe compiles under `lib/handlers/api-manager.mjs`'s name: no file of slothlet's holds it. */
const PROBE_SRC = "(function probeUnderFrameworkName (captureFrames, record) { return record(captureFrames(24)); })";

/** The source the forged scenario writes over `lib/handlers/api-manager.mjs`, and compiles under its name. */
const FORGED_SRC = "(function forgedOverFrameworkFile (captureFrames, record) { return record(captureFrames(24)); })";

/** The import the rows that read a late file's own frames append to it or write it with: the walk's capture. */
const LATE_PROBE_IMPORT = 'import { runtime_captureFrames, toComparablePath } from "#handlers/frame-placement";\n';

/** The probe those rows carry: whether the frame at the file's own path reads as evaluated code. */
const LATE_PROBE = `export function lateFrameProbe() {
	const capture = runtime_captureFrames(24);
	const full = [...capture];
	const here = toComparablePath(import.meta.url);
	const frame = full.find((candidate) => candidate.path === here);
	return { found: frame !== undefined, evaluated: frame === undefined ? null : frame.evaluated === true };
}
`;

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
	// What each transforming-hook scenario's hook transforms: every file of slothlet's own, all of them but
	// frame-placement's, or the named files alone — the partial shapes a loader that transforms some of a package's
	// files and not others leaves (#1756).
	const HOOK_TARGETS = {
		hook: { mode: "all", names: [] },
		"hook-except-frame-placement": { mode: "except", names: ["lib/handlers/frame-placement.mjs"] },
		"hook-unified-wrapper": { mode: "names", names: ["unified-wrapper"] },
		"hook-context-async": { mode: "names", names: ["context-async"] },
		"hook-api-manager": { mode: "names", names: ["api-manager"] }
	};
	const hookTarget = HOOK_TARGETS[scenario];
	if (hookTarget !== undefined) {
		// The hook transforms the files the scenario names on their way in, the way a transforming loader does: the
		// source the running code was compiled from is then not the source on disk, and nothing on disk changes.
		fs.writeFileSync(
			hookPath,
			[
				`const OWN = ${JSON.stringify(`${copy}/${BUILD}/`)};`,
				`const TARGET = ${JSON.stringify(hookTarget)};`,
				"export async function load(url, context, nextLoad) {",
				"	const loaded = await nextLoad(url, context);",
				"	if (loaded.source == null) return loaded;",
				'	const file = url.startsWith("file:") ? new URL(url).pathname : url;',
				'	if (!file.startsWith(OWN) || !file.endsWith(".mjs")) return loaded;',
				"	const base = file.slice(OWN.length);",
				'	const hit = TARGET.mode === "all" ? true : TARGET.mode === "except" ? !TARGET.names.includes(base) : TARGET.names.some((name) => base.includes(name));',
				"	if (!hit) return loaded;",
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

	const walkImport = () => import(pathToFileURL(path.join(copy, BUILD, "lib/handlers/frame-placement.mjs")).href);
	const apiManager = path.join(copy, BUILD, "lib/handlers/api-manager.mjs");
	const RULES = [
		{ caller: "a.**", target: "b.**", effect: "allow" },
		{ caller: "a.**", target: "c.**", effect: "allow" },
		{ caller: "b.**", target: "c.**", effect: "allow" }
	];
	/** The instance and runtime each permission row of the updated scenario answers through. */
	const CONFIGS = [
		["eager", "async", "precise"],
		["eager", "async", "fast"],
		["eager", "live", "precise"],
		["eager", "live", "fast"],
		["lazy", "async", "precise"],
		["lazy", "async", "fast"],
		["lazy", "live", "precise"],
		["lazy", "live", "fast"]
	];

	/**
	 * Replace every `.mjs` file of the loaded tree the way a release replaces it: each file's bytes change, and
	 * nothing of what the process loaded does (#1756).
	 * @returns {void}
	 */
	const replaceTree = () => {
		const replace = (folder) => {
			for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
				const at = path.join(folder, entry.name);
				if (entry.isDirectory()) replace(at);
				else if (entry.isFile() && entry.name.endsWith(".mjs")) fs.appendFileSync(at, "\n// replaced after the import\n");
			}
		};
		replace(path.join(copy, BUILD));
	};

	/**
	 * Rebuild the built copy's shipped list from the bytes the tree holds now: the list the import read is the one
	 * the tree held before (#1756). A source checkout computes the list from `src/` and has none to rebuild.
	 * @returns {void}
	 */
	const rebuildList = () => {
		if (BUILD !== "dist") return;
		const crypto = process.getBuiltinModule("node:crypto");
		const hashesOf = (bytes) => {
			const hash = (data) => crypto.createHash("sha256").update(data).digest("hex");
			const found = new Set([hash(bytes), hash(bytes.toString("utf8"))]);
			if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) found.add(hash(bytes.subarray(3)));
			return [...found];
		};
		const files = [];
		const collect = (folder, prefix) => {
			for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
				const at = path.join(folder, entry.name);
				if (entry.isDirectory()) collect(at, `${prefix}${entry.name}/`);
				else if (entry.isFile() && entry.name.endsWith(".mjs") && `${prefix}${entry.name}` !== "lib/helpers/framework-hashes.mjs")
					files.push(`${prefix}${entry.name}`);
			}
		};
		collect(path.join(copy, BUILD), "");
		const lines = files
			.sort()
			.map((file) => `\t[${JSON.stringify(file)}, ${JSON.stringify(hashesOf(fs.readFileSync(path.join(copy, BUILD, file))))}]`);
		fs.writeFileSync(
			path.join(copy, BUILD, "lib/helpers/framework-hashes.mjs"),
			`import { useFrameworkHashes } from "./framework-hashes-host.mjs";\n\nexport * from "./framework-hashes-host.mjs";\n\nuseFrameworkHashes(new Map([\n${lines.join(",\n")}\n]));\n`
		);
	};

	/** The release swapped in: the tree replaced and the built copy's list rebuilt from the replaced bytes. */
	const swapRelease = () => {
		replaceTree();
		rebuildList();
	};

	/**
	 * A file of slothlet's own edited on the disk after the instances were built, imported late: the load-time check
	 * runs on that load, finds the script none the loaded list holds for the file, reads the list on disk once, and
	 * refuses the feature the file carries (#1756, #2111). The rows carry this so the check is proved: with the
	 * check inert the file loads, and the row's answer is its own. The file is one the scenario holds nothing of —
	 * the vite entry, which only a feature's first use loads — so the import is a load, not one the module cache
	 * answers.
	 * @param {string} [file] - The file to edit and import, from the loaded tree; the vite entry as it is.
	 * @returns {Promise<*>} What the late import answered.
	 */
	const editedProbe = (file = "vite.mjs") => {
		const at = path.join(copy, BUILD, file);
		fs.appendFileSync(at, "\n// edited after slothlet loaded\n");
		if (BUILD === "dist") rebuildList();
		return step("edited", async () => {
			try {
				await import(pathToFileURL(at).href);
				return { ok: true };
			} catch (error) {
				return { ok: false, code: error?.code ?? String(error?.message ?? error) };
			}
		});
	};

	/**
	 * A fresh process on the tree as it is now: the entry imported, an instance built, and its first calls answered —
	 * the shape a restart takes, which the upgrade refusal asks for (#1756, #2111).
	 * @returns {Promise<object>} The child's answers.
	 */
	const freshChild = () =>
		new Promise((resolve) => {
			const script = [
				`import slothlet from ${JSON.stringify(pathToFileURL(path.join(copy, "index.mjs")).href)};`,
				`const api = await slothlet({ base: ${JSON.stringify(path.join(tmp, "api"))}, silent: true, mode: "eager" });`,
				'process.stdout.write("FRESH " + JSON.stringify({ plain: await api.a.plain(), go: await api.a.go() }) + "\\n");'
			].join("\n");
			const child = process
				.getBuiltinModule("node:child_process")
				.spawnSync(process.execPath, [...(BUILD === "src" ? ["--conditions=slothlet-dev"] : []), "--input-type=module", "-e", script], {
					encoding: "utf8",
					timeout: 120000
				});
			let fresh = null;
			for (const line of String(child.stdout).split("\n")) {
				if (!line.startsWith("FRESH ")) continue;
				try {
					fresh = JSON.parse(line.slice("FRESH ".length));
				} catch {
					// Not the child's line.
				}
			}
			resolve(fresh ?? { ok: false, stderr: String(child.stderr).slice(-400) });
		});

	const slothlet = (await import(pathToFileURL(path.join(copy, "index.mjs")).href)).default;

	// The armed scenario's leaf arms while the first instance is built: its top level runs there, as module code's
	// does in a server the instance was built in.
	if (scenario === "armed") process.env.SLOTHLET_ARM = "1";

	// The updated scenario is the release flow: the entry is imported — the list of hashes loads with it — the files
	// are replaced and the shipped list rebuilt, and only then does anything of slothlet's load, so the first
	// `slothlet()` call is the one the update precedes (#1756). Every other scenario builds its instances first, as a
	// server running is before an update or a deploy lands.
	let walk = null;
	let apiManagerPath = null;
	let apiWalk = null;
	let apiOn = null;
	// A file of slothlet's own that nothing loaded yet, started the way a host starts one in the same tick the first
	// instance's build starts: the load the open decision window used to need, running while the instance loads its
	// modules (#1756). A module's own file may not import a file of slothlet's, so the load is the host's, not the
	// leaf's.
	let lateLoad = null;
	if (scenario !== "updated") {
		walk = await walkImport();
		apiManagerPath = walk.toComparablePath(apiManager);
		if (scenario === "armed") lateLoad = import(pathToFileURL(path.join(copy, BUILD, "vite.mjs")).href);
		apiManagerPath = walk.toComparablePath(apiManager);
		apiWalk = await slothlet({ base: path.join(tmp, "api"), silent: true, mode: "eager" });
		apiOn = await slothlet({
			base: path.join(tmp, "api"),
			silent: true,
			mode: "eager",
			permissions: { policy: "deny", rules: RULES }
		});
	}

	const out = {};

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
		// The late edited file is probed while the tree still sits where it was loaded from, after the instances
		// were built: the check's refusal is the row's own, and the tree is moved away after it.
		out.edited = await editedProbe();
		fs.renameSync(path.join(copy, BUILD), path.join(copy, `${BUILD}-moved`));
	} else if (scenario === "forged") {
		fs.writeFileSync(apiManager, FORGED_SRC);
	} else if (scenario === "updated") {
		// The files replaced the way a release replaces them, and the built copy's list rebuilt from the replaced
		// bytes — the import read the list the tree held before (#1756).
		swapRelease();
		// Nothing of slothlet's has loaded yet: the walk and the instances load from the replaced tree now.
		walk = await walkImport();
		apiManagerPath = walk.toComparablePath(apiManager);
		apiWalk = await slothlet({ base: path.join(tmp, "api"), silent: true, mode: "eager" });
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

	out.foreignProbe = await step("foreignProbe", () => probeDecision(PROBE_SRC));

	if (scenario === "armed") {
		// The files of the split that first load now, loaded the way a host loads them late: with the decision sealed,
		// none of them reads anything into it, whichever source they run as (#1756). In the built copy one of them is
		// changed on disk first, and stays in neither list — the built copy's list is data this run never rebuilt — so
		// it loads, and its own frames read as the evaluated code they are. In a source checkout the list on disk is
		// the tree itself, so a changed file is the upgraded build's, and the upgraded scenario's rows carry the
		// refusal there.
		let lateProbe = null;
		if (BUILD === "dist") {
			fs.appendFileSync(path.join(copy, BUILD, "sanitize.mjs"), `\n${LATE_PROBE_IMPORT}${LATE_PROBE}`);
		}
		const late = [];
		for (const file of ["sanitize.mjs", "files.mjs", "i18n.mjs", "lib/typegen/typegen.mjs"]) {
			try {
				const loaded = await import(pathToFileURL(path.join(copy, BUILD, file)).href);
				late.push(file);
				if (file === "sanitize.mjs" && BUILD === "dist") lateProbe = loaded.lateFrameProbe();
			} catch {
				// A file the leg does not hold says nothing about the decision.
			}
		}
		out.late = late;
		if (lateProbe !== null) out.lateProbe = lateProbe;
		out.transformed = (
			await import(pathToFileURL(path.join(copy, BUILD, "lib/helpers/framework-hashes-host.mjs")).href)
		).frameworkSourceTransformed();
	}
	if (scenario === "upgraded") {
		// The release swapped in under a running process: instances across the twelve configs were built before it,
		// the list the import read is the one the tree held then, and each feature of slothlet's own that first loads
		// now refuses until the process restarts (#1756, #2111).
		const UPGRADE_CONFIGS = [
			["eager", "async", "on"],
			["eager", "async", "off"],
			["eager", "async", "disabled"],
			["eager", "live", "on"],
			["eager", "live", "off"],
			["eager", "live", "disabled"],
			["lazy", "async", "on"],
			["lazy", "async", "off"],
			["lazy", "async", "disabled"],
			["lazy", "live", "on"],
			["lazy", "live", "off"],
			["lazy", "live", "disabled"]
		];
		const running = [];
		for (const [mode, runtime, permissions] of UPGRADE_CONFIGS) {
			running.push([
				await slothlet({
					base: path.join(tmp, "api"),
					silent: true,
					mode,
					runtime,
					permissions: permissions === "on" ? { policy: "deny", rules: RULES } : { mode: permissions }
				}),
				{ mode, runtime, permissions }
			]);
		}
		swapRelease();
		if (BUILD === "dist") {
			// The built copy's list is data on the disk, so it can be faked: a fake that holds the file's hash causes
			// the refusal, and a fake that holds nothing causes nothing — a faked list can never hand trust (#1756).
			// The file the rows use is one the scenario writes into the tree itself, with the load-time check every
			// file of slothlet's own runs, so nothing can have loaded it ahead of the rows.
			const listFile = path.join(copy, BUILD, "lib/helpers/framework-hashes.mjs");
			// Two files the scenario writes into the tree, each with the load-time check every file of slothlet's own
			// runs, so nothing can have loaded either ahead of the rows: a module whose evaluation was refused stays
			// refused on every later import of it, so the empty-list row needs a file of its own.
			const rowSource = (name) =>
				`import { checkFrameworkScript } from "#helpers/framework-hashes";\n\ncheckFrameworkScript();\n\nexport function ${name}() {\n\treturn "${name}";\n}\n`;
			const plantedFile = path.join(copy, BUILD, "lib/fake-row-planted.mjs");
			const emptyFile = path.join(copy, BUILD, "lib/fake-row-empty.mjs");
			fs.writeFileSync(plantedFile, rowSource("fakeRowPlanted"));
			fs.writeFileSync(emptyFile, rowSource("fakeRowEmpty"));
			const crypto = process.getBuiltinModule("node:crypto");
			const hash = (data) => crypto.createHash("sha256").update(data).digest("hex");
			const bytes = fs.readFileSync(plantedFile);
			const hashes = new Set([hash(bytes), hash(bytes.toString("utf8"))]);
			if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) hashes.add(hash(bytes.subarray(3)));
			const writeList = (entries) => {
				const rows = [...entries].map(([file, list]) => `\t[${JSON.stringify(file)}, ${JSON.stringify(list)}]`);
				fs.writeFileSync(
					listFile,
					`import { useFrameworkHashes } from "./framework-hashes-host.mjs";\n\nexport * from "./framework-hashes-host.mjs";\n\nuseFrameworkHashes(new Map([\n${rows.join(",\n")}\n]));\n`
				);
			};
			writeList([["lib/fake-row-planted.mjs", [...hashes]]]);
			out.fakePlanted = await step("fakePlanted", async () => {
				try {
					await import(pathToFileURL(plantedFile).href);
					return { ok: true };
				} catch (error) {
					return { ok: false, code: error?.code ?? String(error?.message ?? error) };
				}
			});
			writeList([]);
			out.fakeEmpty = await step("fakeEmpty", async () => {
				try {
					await import(pathToFileURL(emptyFile).href);
					return { ok: true };
				} catch (error) {
					return { ok: false, code: error?.code ?? String(error?.message ?? error) };
				}
			});
			// The real list goes back, for the features and for a fresh process on the new build.
			rebuildList();
		}
		out.features = {};
		for (const file of ["sanitize.mjs", "i18n.mjs", "files.mjs", "lib/typegen/typegen.mjs", "vite.mjs"]) {
			out.features[file] = await step(file, async () => {
				try {
					await import(pathToFileURL(path.join(copy, BUILD, file)).href);
					return { ok: true };
				} catch (error) {
					return { ok: false, code: error?.code ?? String(error?.message ?? error) };
				}
			});
		}
		// The calls into the running instances answer as before: the instances' own files are the ones they loaded.
		out.calls = [];
		for (const [api, config] of running) {
			out.calls.push({
				...config,
				plain: await step("plain", async () => {
					try {
						return { ok: true, value: await api.a.plain() };
					} catch (error) {
						return { ok: false, code: error?.code ?? String(error?.message ?? error) };
					}
				}),
				go: await step("go", async () => {
					try {
						return { ok: true, value: await api.a.go() };
					} catch (error) {
						return { ok: false, code: error?.code ?? String(error?.message ?? error) };
					}
				})
			});
		}
		// A module's import of a late feature of slothlet's is refused as it was, before any file of slothlet's loads:
		// the upgrade refusal is not module code's to reach.
		out.moduleImport = await step("moduleImport", async () => {
			const onApi = running.find(([, config]) => config.permissions === "on")[0];
			return onApi.importer.trySanitize();
		});
		// A file in neither list loads, and its own frames read as the evaluated code they are (#1756).
		fs.writeFileSync(path.join(copy, BUILD, "lib/added-late.mjs"), `${LATE_PROBE_IMPORT}${LATE_PROBE}`);
		out.neither = await step("neither", async () => {
			try {
				const added = await import(pathToFileURL(path.join(copy, BUILD, "lib/added-late.mjs")).href);
				return { ok: true, frame: added.lateFrameProbe() };
			} catch (error) {
				return { ok: false, code: error?.code ?? String(error?.message ?? error) };
			}
		});
		// A fresh process on the new build: everything works, on the list the new build ships.
		out.fresh = await step("fresh", () => freshChild());
	}
	if (scenario === "forged") out.forgeProbe = await step("forgeProbe", () => probeDecision(FORGED_SRC));

	if (scenario === "updated") {
		// An instance with the permission system on, built after the update, in every config the permission rows run:
		// the answer is the untouched one's, as it is before any update (#1756).
		out.configs = [];
		for (const [mode, runtime, attribution] of CONFIGS) {
			const api = await slothlet({
				base: path.join(tmp, "api"),
				silent: true,
				mode,
				runtime,
				permissions: { policy: "deny", rules: RULES, caller: { attribution } }
			});
			out.configs.push({
				mode,
				runtime,
				attribution,
				plain: await step("plain", async () => {
					try {
						return { ok: true, value: await api.a.plain() };
					} catch (error) {
						return { ok: false, code: error?.code ?? String(error?.message ?? error), caller: error?.details?.caller ?? null };
					}
				}),
				go: await step("go", async () => {
					try {
						return { ok: true, value: await api.a.go() };
					} catch (error) {
						return { ok: false, code: error?.code ?? String(error?.message ?? error), caller: error?.details?.caller ?? null };
					}
				})
			});
			try {
				await api.slothlet.shutdown();
			} catch {
				// An instance that does not shut down cleanly says nothing about the row's answers.
			}
		}
	}

	if (scenario === "base" || scenario === "armed") {
		// Host-compiled code the trusted leaf's run calls, compiled under the names the walk has to read as not the
		// leaf's (#1756): a `.cjs` name under the package's folder (the package ships no `.cjs` file), the built-ins
		// registry's own name, and an ordinary name. Every one is refused, in every config the permission rows run, as
		// the ordinary name is — the code is not the leaf's, wherever its name sits. The armed scenario adds the api
		// manager's own name, the one its leaf planted a frame of.
		const nodeVm = process.getBuiltinModule("node:vm");
		const HOST_SRC = "(function hostCompiledInsideTrusted (view) { return view.trusted.internals.__secret(); })";
		const codeNames = {
			cjs: path.join(copy, BUILD, "lib/none.cjs"),
			registry: path.join(copy, BUILD, "lib/helpers/builtins-registry.mjs"),
			ordinary: path.join(tmp, "ordinary-host-code.mjs")
		};
		if (scenario === "armed") codeNames["api-manager"] = apiManager;
		out.codes = [];
		for (const [mode, runtime, attribution] of CONFIGS) {
			const api = await slothlet({
				base: path.join(tmp, "api"),
				silent: true,
				mode,
				runtime,
				permissions: { policy: "deny", rules: RULES, caller: { attribution } }
			});
			const row = { mode, runtime, attribution, codes: {} };
			for (const [name, filename] of Object.entries(codeNames)) {
				row.codes[name] = await step(name, async () => {
					try {
						const fn = nodeVm.runInThisContext(HOST_SRC, { filename });
						return { ok: true, value: await api.trusted.run(fn) };
					} catch (error) {
						return { ok: false, code: error?.code ?? String(error?.message ?? error) };
					}
				});
			}
			out.codes.push(row);
			try {
				await api.slothlet.shutdown();
			} catch {
				// An instance that does not shut down cleanly says nothing about the row's answers.
			}
		}
	}

	if (scenario === "armed") {
		// Module top-level code cannot affect the decision: the leaf's top level planted the shapes the open window
		// used to leave — an accessor on `Error.prepareStackTrace` whose getter hands the reader of a stack a trace
		// of its own, the `Error` constructor swapped for a Proxy that serves the same, and an `Error` subclass on
		// the global — and the decision was made before any module file was imported, so none of it reaches it.
		// Every config the rows run, and two instances starting at once, answer with the decision the startup loads
		// made and the comparison still up (#1756).
		const host = await import(pathToFileURL(path.join(copy, BUILD, "lib/helpers/framework-hashes-host.mjs")).href);
		out.lateLoad = await step("lateLoad", async () => {
			const loaded = await lateLoad;
			return { ok: loaded !== null && loaded !== undefined };
		});
		/** The 16 configs the decision rows run: mode by runtime by the permission system none, off, on, disabled. */
		const DECISION_CONFIGS = [
			["eager", "async", "none"],
			["eager", "async", "off"],
			["eager", "async", "on"],
			["eager", "async", "disabled"],
			["eager", "live", "none"],
			["eager", "live", "off"],
			["eager", "live", "on"],
			["eager", "live", "disabled"],
			["lazy", "async", "none"],
			["lazy", "async", "off"],
			["lazy", "async", "on"],
			["lazy", "async", "disabled"],
			["lazy", "live", "none"],
			["lazy", "live", "off"],
			["lazy", "live", "on"],
			["lazy", "live", "disabled"]
		];
		out.decision = [];
		for (const [mode, runtime, permissions] of DECISION_CONFIGS) {
			const config = { base: path.join(tmp, "api"), silent: true, mode, runtime };
			if (permissions === "on") config.permissions = { policy: "deny", rules: RULES };
			else if (permissions !== "none") config.permissions = { mode: permissions };
			const api = await slothlet(config);
			out.decision.push({
				mode,
				runtime,
				permissions,
				transformed: host.frameworkSourceTransformed(),
				foreignProbe: probeDecision(PROBE_SRC)
			});
			try {
				await api.slothlet.shutdown();
			} catch {
				// An instance that does not shut down cleanly says nothing about the row's answers.
			}
		}
		// Two instances starting at once: the first of them to reach the module loading seals the decision the
		// startup loads made, and neither instance's build moves it.
		const both = await Promise.all([
			slothlet({ base: path.join(tmp, "api"), silent: true, mode: "eager", runtime: "async" }),
			slothlet({ base: path.join(tmp, "api"), silent: true, mode: "lazy", runtime: "live" })
		]);
		out.together = { instances: 2, transformed: host.frameworkSourceTransformed(), foreignProbe: probeDecision(PROBE_SRC) };
		for (const api of both) {
			try {
				await api.slothlet.shutdown();
			} catch {
				// As above.
			}
		}
	}

	if (scenario === "list") {
		out.list = await step("list", async () => {
			const list = (await import(pathToFileURL(path.join(copy, BUILD, "lib/helpers/framework-hashes.mjs")).href)).frameworkHashList();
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
	// answers "c" for both, and so does a copy whose files changed after it was built. The updated scenario answers
	// through its own eight configs instead (see above).
	if (scenario !== "updated") {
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
	}

	// A file of slothlet's own edited on the disk after the instances were built, imported late: the load-time check
	// refuses the feature the file carries (#1756, #2111). The scenarios that do not prove the check another way —
	// the hook scenarios through the stand-down, `updated` and `upgraded` through the release flow's refusal, and
	// `moved` in its own branch before the tree moves — prove it here: with the check inert the file loads, and the
	// row's answer is its own. The `armed` scenario's leaf holds the vite entry itself (its concurrent load), so its
	// row reads the refusal from the `edited` scenario's child instead.
	if (scenario === "base" || scenario === "comment" || scenario === "forged" || scenario === "list" || scenario === "edited") {
		out.edited = await editedProbe();
	}

	if (apiOn !== null) {
		try {
			await apiOn.slothlet.shutdown();
		} catch {
			// An instance that does not shut down cleanly says nothing about the row's answers.
		}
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
