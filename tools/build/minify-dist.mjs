/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tools/build/minify-dist.mjs
 *	@Date: 2026-04-26T00:00:00-07:00 (1777186800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T17:18:47-08:00 (1796606327)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fully minifies all `.mjs` files in `dist/` using esbuild.
 *
 * @description
 * Runs after `build:dist` (which copies src/ → dist/) and before
 * `build:prepend-license` (which prepends the Apache copyright header plus
 * the version watermark). That ordering is intentional: esbuild strips all
 * comments during processing, so the license header must be added after,
 * not before.
 *
 * Each file is transformed individually (not bundled) so the existing
 * self-referencing import graph (`@cldmv/slothlet/...`) is preserved
 * unchanged — one file per module, no merging, splitting or moving of code
 * between files. Identifiers and syntax are minified; `keepNames` keeps
 * every function's and class's original `name`, so introspection and stack
 * traces stay meaningful.
 *
 * The `.mjs` extension is kept on every output file to maintain ESM
 * semantics and stay compatible with the package exports map.
 *
 * esbuild is an optional peer dependency. When it is not installed the
 * script exits with a clear warning rather than a hard failure so that
 * environments that don't need stripped output (e.g. `--conditions
 * slothlet-dev` dev runs) are unaffected.
 *
 * @module @cldmv/slothlet/tools/build/minify-dist
 * @package
 * @internal
 *
 * @example
 * node tools/build/minify-dist.mjs
 * node tools/build/minify-dist.mjs --out=tmp/i18n-pack-build/dist
 */

import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "../..");
const distDir = path.join(projectRoot, "dist");

/**
 * The directory to minify: the repo's own `dist/` unless `--out=<dir>` says otherwise — the scratch
 * build the i18n pack staging makes when the repo has no dist is minified where it stands, never in
 * the repo's `dist/` (#1174).
 * @returns {string} Absolute path of the directory to minify in place.
 */
function targetDir() {
	for (const arg of process.argv.slice(2)) {
		if (arg.startsWith("--out=")) return path.resolve(arg.slice(6));
	}
	return distDir;
}

/**
 * Recursively collect all `.mjs` file paths under a directory.
 *
 * @param {string} dir - Root directory to walk.
 * @returns {Promise<string[]>} Absolute paths of every `.mjs` file found.
 * @example
 * const files = await collectMjs("/project/dist");
 */
async function collectMjs(dir) {
	const { readdir } = await import("node:fs/promises");
	/** @type {string[]} */
	const results = [];
	const entries = await readdir(dir, { withFileTypes: true });
	for (const entry of entries) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			results.push(...(await collectMjs(full)));
		} else if (entry.isFile() && entry.name.endsWith(".mjs")) {
			results.push(full);
		}
	}
	return results;
}

/**
 * Minify all `.mjs` files in `dist/` in-place using esbuild's transform API:
 * whitespace, comments, identifiers and syntax are all minified, with
 * `keepNames` preserving every function's and class's original `name`.
 * Each file is transformed individually (never bundled). The `.mjs`
 * extension is preserved on every output file.
 *
 * @returns {Promise<void>}
 * @throws {Error} When dist/ does not exist or esbuild transform fails for a file.
 * @example
 * node tools/build/minify-dist.mjs
 */
async function minifyDist() {
	const target = targetDir();
	// Guard: the target must exist (build:dist runs before this step).
	if (!existsSync(target)) {
		console.error(`❌  ${target} not found — run build:dist first.`);
		process.exit(1);
	}

	// Load esbuild — it is an optional peer dep; fail gracefully when absent.
	let esbuild;
	try {
		const mod = await import("esbuild");
		esbuild = mod.default ?? mod;
	} catch {
		console.warn("⚠️  esbuild not found — skipping dist minification.");
		console.warn("   Install it with: npm install --save-dev esbuild");
		process.exit(0);
	}

	const files = await collectMjs(target);

	if (files.length === 0) {
		console.warn("⚠️  No .mjs files found in dist/ — nothing to minify.");
		process.exit(0);
	}

	console.log(`🗜️  Minifying ${files.length} files…`);

	let minified = 0;
	let failed = 0;
	let savedBytes = 0;

	for (const file of files) {
		const source = await readFile(file, "utf8");

		let result;
		try {
			result = await esbuild.transform(source, {
				// Transform only — do NOT bundle; preserves all import specifiers.
				loader: "js",
				// esnext: no syntax lowering — we want zero transformations beyond
				// whitespace/comment stripping. Using a versioned target (e.g. node16)
				// causes esbuild to downlevel class syntax (static fields, private
				// fields) which breaks TypeScript's ability to generate declarations.
				target: "esnext",
				format: "esm",
				// Full minification: whitespace, identifiers and syntax — while
				// keepNames keeps every function's and class's original `name`,
				// so runtime introspection (fn.name, constructor.name) and stack
				// traces stay meaningful.
				minifyWhitespace: true,
				minifyIdentifiers: true,
				minifySyntax: true,
				keepNames: true,
				// Drop all comments including legal ones — the Apache header and
				// the version watermark are prepended as the single canonical
				// notice by build:prepend-license.
				legalComments: "none"
			});
		} catch (err) {
			console.error(`❌  Failed to minify ${path.relative(projectRoot, file)}: ${err.message}`);
			failed++;
			continue;
		}

		const before = Buffer.byteLength(source, "utf8");
		const after = Buffer.byteLength(result.code, "utf8");
		savedBytes += before - after;

		// esbuild always appends a trailing newline; keep it for consistency.
		await writeFile(file, result.code, "utf8");
		minified++;
	}

	const savedKb = (savedBytes / 1024).toFixed(1);
	console.log(`✅  Minified ${minified}/${files.length} files — saved ${savedKb} KB`);

	if (failed > 0) {
		console.error(`❌  ${failed} file(s) failed — see errors above.`);
		process.exit(1);
	}
}

minifyDist();
