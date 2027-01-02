/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tools/build/build-subpackages.mjs
 *	@Date: 2026-06-08T23:00:20-07:00 (1780984820)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T19:21:22-08:00 (1798860082)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Carve the satellite sub-packages from the main build output and stage each as a
 * publish-ready directory. One source repo, multiple published packages.
 * @module @cldmv/slothlet/tools/build-subpackages
 * @internal
 * @description
 * The main build emits `dist/` and `types/dist/`. This step slices that output into standalone
 * packages (`@cldmv/slothlet-i18n`, `@cldmv/slothlet-types`), and stages the code-carrying
 * `@cldmv/slothlet-migrate` tool from its own source under `packaging/slothlet-migrate/`. Each gets a
 * generated `package.json` assembled from three layers:
 *
 *   1. inherited — org / legal / marketing fields copied verbatim from the root package.json.
 *   2. authored  — description + keywords (and any explicit overrides) from packaging/<name>/package.json.
 *   3. computed  — name (scope + folder), version (root), exports, files, peerDependencies.
 *
 * Precedence is computed > authored > inherited. Output is staged under `dist-packages/<name>/`
 * (gitignored); the release workflow handles publishing, not this script.
 *
 * @example
 * // after building the main package:
 * node tools/build/build-subpackages.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkDeclarationTrees, stampDeclarationTrees } from "./declaration-headers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.dirname(path.dirname(__dirname));
const packagingDir = path.join(projectRoot, "packaging");
const outRoot = process.env.SUBPACKAGES_OUT || path.join(projectRoot, "dist-packages");
// The dist the carve reads — the repo's own build output by default. A scratch build elsewhere (the
// i18n pack staging builds one when the repo has no dist, #1174) points this at itself, so staging
// never has to build into the repo's dist/.
const distRoot = process.env.SUBPACKAGES_DIST || path.join(projectRoot, "dist");

/**
 * Locales that ship inside @cldmv/slothlet itself (en-us is also statically imported there).
 * Everything else is carved into @cldmv/slothlet-i18n.
 * @internal
 */
const BASE_LOCALES = new Set(["en-us"]);

/**
 * Whether to ship TypeScript declaration maps (.d.mts.map) in the types package. Off by default:
 * the maps point at the minified dist/ and the readable source is stripped on publish, so they add
 * ~27% to the payload for a near-useless "go to definition". Flip on (and ship the source) only for
 * a deliberate source-navigation build — otherwise we generally would not ship them.
 * @internal
 */
const INCLUDE_DECLARATION_MAPS = false;

/**
 * Root package.json fields copied verbatim onto every sub-package.
 * @internal
 */
const INHERIT_FIELDS = ["license", "author", "contributors", "funding", "repository", "bugs", "homepage", "publishConfig", "type", "engines", "sideEffects"];

/* ---------- small fs / json helpers ---------- */

function readJson(file) {
	return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, obj) {
	fs.writeFileSync(file, JSON.stringify(obj, null, "\t") + "\n");
}

function ensureDir(dir) {
	fs.mkdirSync(dir, { recursive: true });
}

function emptyDir(dir) {
	fs.rmSync(dir, { recursive: true, force: true });
	ensureDir(dir);
}

function copyIfExists(src, dst) {
	if (fs.existsSync(src)) fs.copyFileSync(src, dst);
}

/**
 * Recursively copy a source tree (used for the code-carrying migrate package).
 * @internal
 */
function copyTree(srcDir, dstDir) {
	ensureDir(dstDir);
	let files = 0;
	let bytes = 0;
	for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
		const src = path.join(srcDir, entry.name);
		const dst = path.join(dstDir, entry.name);
		if (entry.isDirectory()) {
			const sub = copyTree(src, dst);
			files += sub.files;
			bytes += sub.bytes;
			continue;
		}
		fs.copyFileSync(src, dst);
		files++;
		bytes += fs.statSync(dst).size;
	}
	return { files, bytes };
}

/**
 * Recursively copy a tsc declaration tree. Declaration maps only aid "go to definition" when the
 * original source ships too — it doesn't here — so unless INCLUDE_DECLARATION_MAPS is set, .d.mts.map
 * files are skipped and the now-dangling `sourceMappingURL` comment is stripped from each .d.mts.
 * @internal
 */
function copyDeclarations(srcDir, dstDir) {
	ensureDir(dstDir);
	let files = 0;
	let bytes = 0;
	for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
		const src = path.join(srcDir, entry.name);
		const dst = path.join(dstDir, entry.name);
		if (entry.isDirectory()) {
			const sub = copyDeclarations(src, dst);
			files += sub.files;
			bytes += sub.bytes;
			continue;
		}
		if (!INCLUDE_DECLARATION_MAPS && entry.name.endsWith(".d.mts.map")) continue;
		if (!INCLUDE_DECLARATION_MAPS && entry.name.endsWith(".d.mts")) {
			let txt = fs.readFileSync(src, "utf8").replace(/\r?\n\/\/# sourceMappingURL=[^\r\n]*\s*$/, "");
			if (!txt.endsWith("\n")) txt += "\n";
			fs.writeFileSync(dst, txt);
		} else {
			fs.copyFileSync(src, dst);
		}
		files++;
		bytes += fs.statSync(dst).size;
	}
	return { files, bytes };
}

function rel(p) {
	return path.relative(projectRoot, p) || ".";
}

function formatBytes(n) {
	if (n < 1024) return `${n} B`;
	if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
	return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Derive the published name from the root scope and the scaffold folder name
 * (packaging/slothlet-i18n -> @cldmv/slothlet-i18n). An explicit `name` in the scaffold wins.
 * @internal
 */
function deriveName(coreName, folder) {
	const scope = coreName.startsWith("@") ? coreName.split("/")[0] : null;
	return scope ? `${scope}/${folder}` : folder;
}

/**
 * Consumer-facing surface only (2026-09 scoping decision, v4 entry points). Slothlet's internals are
 * package-private `imports` (`#builders/*`, `#handlers/*`, `#helpers/*`, …), and `./i18n` and the
 * mode-specific `./runtime/async` / `./runtime/live` are not typed consumer contracts. Publishing full
 * types for those just invites consumers to depend on implementation details that can change at any
 * time. The ones here are the real, documented consumer surface (with the root `.`, the `slothlet()`
 * factory): the unified runtime context interface (not its mode-specific implementations), the
 * thrown/emitted error classes, the standalone `slothlet typegen` generator (explicitly documented as
 * CLI-and-programmatic, docs/TYPESCRIPT.md), the vite/vitest plugin, the browser file-list helpers and
 * the property-name sanitizer.
 * @internal
 */
const CONSUMER_EXACT_EXPORTS = new Set(["./runtime", "./errors", "./typegen", "./vite", "./files", "./sanitize"]);

/**
 * Build the standalone types package's export map from the core export map, restricted to
 * {@link CONSUMER_EXACT_EXPORTS}. Core's
 * `default` types condition now points at the shipped stubs, so the canonical declaration layout is
 * read from the `slothlet-dev` condition (./types/src/X) instead — the satellite carries a copy of
 * that same tree (./X). The root `.` maps to the generated aggregator (./index.d.mts). Anything not
 * on the consumer allowlist is dropped from THIS map — this function's return value is also the
 * source of truth `build-typestubs.mjs` consults to decide, per core export, whether to ship a
 * re-export stub (carried here) or a self-contained declaration copy (not carried here). Do not
 * assume a dropped export's core stub simply "fails to resolve" — `build-typestubs.mjs` is
 * responsible for giving it a working, self-contained declaration instead.
 * @internal
 */
export function computeTypesExports(coreExports) {
	const srcPrefix = "./types/src/";
	const srcDir = path.join(projectRoot, "types", "src");
	const out = { "./package.json": "./package.json" };
	for (const [key, value] of Object.entries(coreExports || {})) {
		if (key === "./package.json") continue;
		if (key === ".") {
			out["."] = { types: "./index.d.mts" }; // generated root aggregator (no types/src/index.d.mts)
			continue;
		}
		if (!value || typeof value !== "object") continue;
		const dev = value["slothlet-dev"];
		const devTypes = dev && typeof dev === "object" && typeof dev.types === "string" ? dev.types : null;
		if (!devTypes || !devTypes.startsWith(srcPrefix)) continue; // skips any export whose dev types are not under ./types/src/
		const rest = devTypes.slice(srcPrefix.length); // lib/runtime/runtime.d.mts | vite.d.mts
		if (!CONSUMER_EXACT_EXPORTS.has(key)) continue;
		const probe = rest.includes("*") ? path.posix.dirname(rest) : rest;
		if (!fs.existsSync(path.join(srcDir, probe))) continue; // only what the satellite actually ships
		out[key] = { types: "./" + rest };
	}
	return out;
}

/**
 * Build the standalone types package's `imports` map from the core `imports` map. Core keeps its
 * internals out of the public `exports` (they resolve via package `imports` as `#builders/*`,
 * `#handlers/*`, `#helpers/*`, `#slothlet`, …). The carved declarations still reference those `#`-specifiers in
 * type positions (e.g. `import("#factories/component-base")`), so the satellite must republish the
 * same subpath-imports — pointing at its own copied `.d.mts` mirror — or a consumer's type-checker
 * cannot resolve them. Types-only: a single `types` condition per key.
 * @internal
 */
function computeTypesImports(coreImports) {
	const srcPrefix = "./types/src/";
	const distDir = path.join(projectRoot, "types", "dist");
	const out = {};
	for (const [key, value] of Object.entries(coreImports || {})) {
		if (!value || typeof value !== "object") continue;
		const dev = value["slothlet-dev"];
		const devTypes = dev && typeof dev === "object" && typeof dev.types === "string" ? dev.types : null;
		if (!devTypes || !devTypes.startsWith(srcPrefix)) continue;
		const rest = devTypes.slice(srcPrefix.length); // lib/handlers/*.d.mts | lib/factories/*.d.mts
		const probe = rest.includes("*") ? path.posix.dirname(rest) : rest;
		if (!fs.existsSync(path.join(distDir, probe))) continue; // only what the satellite actually ships
		out[key] = { types: "./" + rest };
	}
	return out;
}

/**
 * The satellite has no `types/dist/index.d.mts` (the core root declaration lives at types/index.d.mts
 * and references src). Emit a small aggregator so `@cldmv/slothlet-types` has a `.` entry that mirrors
 * core's root surface — the default-bearing `slothlet` function.
 * @internal
 */
function writeTypesRootIndex(outDir) {
	const body =
		`// AUTO-GENERATED by tools/build/build-subpackages.mjs — do not edit.\n` +
		`export * from "./slothlet.mjs";\n` +
		`export { default } from "./slothlet.mjs";\n`;
	fs.writeFileSync(path.join(outDir, "index.d.mts"), body);
}

/* ---------- per-package carve rules ---------- */

const RULES = {
	"slothlet-i18n": {
		stage(_core, { outDir }) {
			const srcDir = path.join(distRoot, "lib", "i18n", "languages");
			if (!fs.existsSync(srcDir)) {
				throw new Error(`missing ${rel(srcDir)} — build the dist the carve reads first (the repo's dist/, or the one SUBPACKAGES_DIST names)`);
			}
			const langOut = path.join(outDir, "languages");
			ensureDir(langOut);
			let files = 0;
			let bytes = 0;
			for (const name of fs.readdirSync(srcDir)) {
				if (!name.endsWith(".json")) continue;
				if (BASE_LOCALES.has(name.replace(/\.json$/, ""))) continue; // en-us stays in core
				const dst = path.join(langOut, name);
				fs.copyFileSync(path.join(srcDir, name), dst);
				files++;
				bytes += fs.statSync(dst).size;
			}
			return { files, bytes };
		},
		compute(core) {
			return {
				exports: {
					"./package.json": "./package.json",
					"./language/*": "./languages/*"
				},
				files: ["languages/", "README.md", "LICENSE"],
				// The locale data is consumed BY core (via import.meta.resolve), so core is an optional
				// peer: declared for version-mismatch visibility, optional so installing the pack before
				// core never hard-errors. A caret range — a project that upgrades core without the pack
				// keeps installing (#2699: an exact pin makes every later npm install fail with
				// ERESOLVE). Mirrors the types satellite.
				peerDependencies: { [core.name]: `^${core.version}` },
				peerDependenciesMeta: { [core.name]: { optional: true } }
			};
		}
	},

	"slothlet-migrate": {
		// A standalone CLI with its own code (not carved from the core build): it does not import
		// @cldmv/slothlet at all, so core declares no peer on it and it declares none on core.
		corePeer: false,
		stage(_core, { outDir }) {
			const srcRoot = path.join(packagingDir, "slothlet-migrate");
			let files = 0;
			let bytes = 0;
			for (const dir of ["bin", "src", "data"]) {
				const from = path.join(srcRoot, dir);
				if (!fs.existsSync(from)) continue;
				const copied = copyTree(from, path.join(outDir, dir));
				files += copied.files;
				bytes += copied.bytes;
			}
			const bin = path.join(outDir, "bin", "slothlet-migrate.mjs");
			if (fs.existsSync(bin)) fs.chmodSync(bin, 0o755);
			return { files, bytes };
		},
		compute(core) {
			// The rewrite engine parses with acorn; pin the range core's own build and tests use.
			const acorn = core.devDependencies && core.devDependencies.acorn;
			if (!acorn) throw new Error("core package.json has no acorn devDependency to take the migrate package's range from");
			return {
				exports: {
					".": "./src/index.mjs",
					"./package.json": "./package.json"
				},
				files: ["bin/", "src/", "data/", "README.md", "LICENSE"],
				dependencies: { acorn }
			};
		}
	},

	"slothlet-types": {
		stage(_core, { outDir }) {
			// Carve from types/src, NOT types/dist: both trees mirror the identical file list and
			// import specifiers (tsc compiles src/**/*.mjs and dist/**/*.mjs into the same output
			// shape under types/), but build:minify strips ALL comments from dist/ before types:build
			// ever runs — so a types/dist declaration has none of the JSDoc-derived parameter/return
			// types the source actually has, degrading almost every signature to `any` for real
			// consumers of this package. types/src carries the real, JSDoc-rich declarations
			// build-typestubs.mjs's own docs already claim ship here ("the real declarations live in
			// the standalone @cldmv/slothlet-types package") — carving from dist never actually
			// delivered on that.
			const srcDir = path.join(projectRoot, "types", "src");
			if (!fs.existsSync(srcDir)) {
				throw new Error(`missing ${rel(srcDir)} — run "npm run types:build" first`);
			}
			const copied = copyDeclarations(srcDir, outDir);
			writeTypesRootIndex(outDir); // root aggregator so the package has a `.` entry
			const idx = fs.statSync(path.join(outDir, "index.d.mts"));
			return { files: copied.files + 1, bytes: copied.bytes + idx.size };
		},
		compute(core) {
			// Consumers reach these declarations because @cldmv/slothlet ships stubs that re-export from
			// this package (the `default` types condition). It is core's optional `@cldmv/slothlet-types`
			// peer dependency; missing here means TypeScript reports a "Cannot find module" on import.
			const files = ["**/*.d.mts", "README.md", "LICENSE"];
			if (INCLUDE_DECLARATION_MAPS) files.splice(1, 0, "**/*.d.mts.map");
			const typesImports = computeTypesImports(core.imports);
			return {
				exports: computeTypesExports(core.exports),
				// Republish core's `#…` subpath-imports so the carved
				// declarations' internal `import("#…")` type references resolve inside the satellite.
				...(Object.keys(typesImports).length ? { imports: typesImports } : {}),
				files,
				// Core is a real (required-in-practice) peer: the carved declarations contain
				// self-referencing `@cldmv/slothlet/*` specifiers. Optional meta keeps install-order
				// flexible. A caret range — a project that upgrades core without the satellite keeps
				// installing (#2699: an exact pin makes every later npm install fail with ERESOLVE).
				peerDependencies: { [core.name]: `^${core.version}` },
				peerDependenciesMeta: { [core.name]: { optional: true } }
			};
		}
	}
};

/* ---------- merge + main ---------- */

/**
 * Assemble the final manifest from the three layers (computed > authored > inherited),
 * then re-emit with identity fields first for a readable, stable file.
 * @internal
 */
function buildManifest(folder, core, authored, computed) {
	const merged = {};
	for (const field of INHERIT_FIELDS) {
		if (field in core) merged[field] = core[field];
	}
	Object.assign(merged, authored, computed);
	merged.name = authored.name || deriveName(core.name, folder);
	merged.version = core.version;
	// npm provenance requires `repository` with a `directory` pointing at where the package lives in
	// the core repo (the satellite is carved from this build; its config lives under packaging/<name>).
	if (merged.repository && typeof merged.repository === "object") {
		merged.repository = { ...merged.repository, directory: `packaging/${folder}` };
	}

	const ordered = {
		name: merged.name,
		version: merged.version,
		description: merged.description,
		keywords: merged.keywords
	};
	for (const [key, value] of Object.entries(merged)) {
		if (!(key in ordered)) ordered[key] = value;
	}
	return ordered;
}

/**
 * Lockstep guard: the satellites take a caret range on core (`^core.version`, #2699), so core's own
 * optional-peer range on a satellite must (a) exist and (b) share core's major — otherwise a consumer
 * who installs both gets an unsatisfiable peer. Core's range (e.g. `^3.11.0`) is a static literal;
 * this fails the build loudly if a future major bump forgets to widen it, instead of shipping a
 * broken range. Passes pre-bump (3.10.0 vs `^3.11.0` are both major 3) and post-bump.
 * @internal
 */
function assertCorePeerRange(core, satelliteName) {
	const range = core.peerDependencies && core.peerDependencies[satelliteName];
	if (!range) {
		throw new Error(
			`core package.json is missing an optional peerDependency on ${satelliteName} ` +
				`— add "${satelliteName}": "^${core.version}" + peerDependenciesMeta.${satelliteName}.optional`
		);
	}
	const coreMajor = String(core.version).split(".")[0];
	const rangeMajor = String(range).replace(/^[^0-9]*/, "").split(".")[0];
	if (rangeMajor !== coreMajor) {
		throw new Error(
			`core's peerDependency range for ${satelliteName} ("${range}") is major ${rangeMajor}, ` +
				`but core is ${core.version} (major ${coreMajor}). Update the range to "^${coreMajor}.x".`
		);
	}
}

async function main() {
	if (!fs.existsSync(packagingDir)) {
		throw new Error(`no packaging/ directory at ${rel(packagingDir)}`);
	}
	const core = readJson(path.join(projectRoot, "package.json"));
	emptyDir(outRoot);

	// Sort so the carve order is deterministic across platforms/filesystems (readdirSync order is not
	// guaranteed). Alphabetical order also carves `slothlet-i18n` before `slothlet-types`, so the i18n
	// pack is produced even when the types carve later fails for missing built types — which the test
	// runner's pack staging relies on (tests/vitests/setup/i18n-pack-fixture.mjs).
	const folders = fs
		.readdirSync(packagingDir, { withFileTypes: true })
		.filter((d) => d.isDirectory())
		.map((d) => d.name)
		.sort();

	for (const folder of folders) {
		const rule = RULES[folder];
		if (!rule) {
			console.warn(`• ${folder}: no carve rule — skipped`);
			continue;
		}
		const authored = readJson(path.join(packagingDir, folder, "package.json"));
		const outDir = path.join(outRoot, folder);
		ensureDir(outDir);

		const staged = rule.stage(core, { outDir });
		const computed = rule.compute(core);
		const manifest = buildManifest(folder, core, authored, computed);
		if (rule.corePeer !== false) assertCorePeerRange(core, manifest.name); // lockstep guard — fails loudly on peer-range drift

		writeJson(path.join(outDir, "package.json"), manifest);
		copyIfExists(path.join(packagingDir, folder, "README.md"), path.join(outDir, "README.md"));
		copyIfExists(path.join(projectRoot, "LICENSE"), path.join(outDir, "LICENSE"));

		console.log(`✓ ${manifest.name}@${manifest.version} → ${rel(outDir)} (${staged.files} files, ${formatBytes(staged.bytes)})`);
	}

	// #1007 — stamp the types satellite's declarations in the layout they ship in (its own package
	// root, so @Filename is package-relative) and fail the build when one is bare or wrong.
	await stampDeclarationTrees({
		projectRoot,
		configFile: path.join(projectRoot, ".configs", "fix-headers.json"),
		trees: [{ dir: path.join(outRoot, "slothlet-types"), project: "@cldmv/slothlet-types" }]
	});
	checkDeclarationTrees({
		projectRoot,
		trees: [{ dir: path.join(outRoot, "slothlet-types"), project: "@cldmv/slothlet-types", filenamePrefix: "" }]
	});
	console.log("✓ slothlet-types declarations stamped and checked");
}

// Run if called directly — computeTypesExports is also imported by build-typestubs.mjs, which must
// not trigger a second full subpackage-staging pass as a side effect of that import.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		await main();
	} catch (err) {
		console.error(`build-subpackages failed: ${err.message}`);
		process.exitCode = 1;
	}
}
