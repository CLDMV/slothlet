/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tools/build/prepend-license.mjs
 *	@Date: 2025-09-09T08:06:19-07:00 (1757430379)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:47:56-08:00 (1798825676)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview License header prepending utility for build artifacts that automatically detects owner information and adds Apache License headers.
 * @module @cldmv/slothlet/tools/prepend-license
 * @package
 * @internal
 * @description
 * Automatically prepends Apache License Version 2.0 headers to all applicable source files in a target directory.
 * Intelligently extracts owner information from package.json and handles various file types with appropriate
 * comment syntax.
 *
 * Key features:
 * - Auto-detects owner from package.json author/contributors fields
 * - Stamps a one-line version watermark (`/*!` + `<pkg> v<version> | Apache-2.0`) above the Apache header on JavaScript-family files, re-stamped on every run
 * - Supports multiple file types with appropriate comment syntax (.js, .css, .html, .json, etc.)
 * - Preserves shebang lines when present
 * - Skips files that already have Apache license headers
 * - Intelligent comment removal that doesn't break string literals containing "//"
 * - Configurable via command line arguments (--owner, --year)
 *
 * Technical implementation:
 * - Uses regex-based parsing to identify existing license headers
 * - Implements safe comment removal that preserves string content
 * - Recursively walks directory trees while skipping node_modules and .git
 * - Reads license template from .configs/license-header.txt
 * - Supports various comment syntaxes based on file extensions
 *
 * @example
 * // Apply to default dist/ directory with auto-detected owner
 * node tools/prepend-license.mjs
 *
 * @example
 * // Apply to specific directory with custom owner and year
 * node tools/prepend-license.mjs --owner "ACME Corp" --year "2024" ./build
 *
 * @example
 * // Apply to current directory
 * node tools/prepend-license.mjs .
 */

import { promises as fs, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEXT_EXTS = new Set([".js", ".mjs", ".cjs", ".css", ".scss", ".less", ".html", ".jsonc", ".yml", ".yaml"]);

const APACHE_MARKER = "Licensed under the Apache License, Version 2.0";
const root = path.join(__dirname, "../..");
const licensePath = path.join(root, ".configs", "license-header.txt");

/**
 * Escape a string for literal use inside a regular expression.
 * @internal
 * @private
 * @param {string} s - String to escape.
 * @returns {string} Regex-safe string.
 */
function escapeRegExp(s) {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Load the package name and version from the root package.json.
 * The watermark carries the publish-time version: the release machinery bumps
 * package.json before the publish build runs, so a build-time read is the
 * publish-time version.
 * @internal
 * @private
 * @async
 * @returns {Promise<{name: string, version: string}>} Package name and version ("unknown" when unreadable).
 */
async function loadPackageInfo() {
	try {
		const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
		return { name: pkg.name ?? "unknown", version: pkg.version ?? "unknown" };
	} catch {
		return { name: "unknown", version: "unknown" };
	}
}

/**
 * Build the one-line version watermark prepended above the Apache header on
 * every JavaScript-family dist file.
 * @internal
 * @private
 * @param {{name: string, version: string}} pkg - Package name and version.
 * @returns {string} The one-line watermark comment: `/*!` + ` ` + package name + ` v` + version + ` | Apache-2.0 ` + the comment close.
 */
function makeWatermark(pkg) {
	return `/*! ${pkg.name} v${pkg.version} | Apache-2.0 */`;
}

/**
 * Pattern matching a previously stamped watermark of this package (any
 * version), so a re-run re-stamps instead of stacking watermarks.
 * @internal
 * @private
 * @param {string} pkgName - Package name.
 * @returns {RegExp} Anchored pattern for a leading watermark comment.
 */
function makeWatermarkPattern(pkgName) {
	// Any version text up to the `|` delimiter — a prerelease (e.g. `v4.1.0-rc.1`) must
	// re-stamp too, not only strict `x.y.z` versions.
	return new RegExp(`^/\\*! ${escapeRegExp(pkgName)} v[^*\\n]* \\| Apache-2\\.0 \\*/\\s*`);
}

/**
 * Parse command line arguments for owner, year, and target directory.
 * @internal
 * @private
 * @param {string[]} argv - Command line arguments array
 * @returns {{dir: string|null, owner: string|null, year: string|null}} Parsed arguments
 */
function parseArgv(argv) {
	const out = { dir: null, owner: null, year: null };
	for (let i = 2; i < argv.length; i++) {
		const a = argv[i];
		if (a === "--owner") out.owner = argv[++i] ?? null;
		else if (a.startsWith("--owner=")) out.owner = a.slice(8);
		else if (a === "--year") out.year = argv[++i] ?? null;
		else if (a.startsWith("--year=")) out.year = a.slice(7);
		else if (!a.startsWith("-") && !out.dir) out.dir = a; // first non-flag = target dir
	}
	return out;
}

/**
 * Parse person string in package.json format.
 * @internal
 * @private
 * @param {string} s - Person string like "Name <email> (Company)"
 * @returns {object} Parsed person object with name and optional company properties
 */
function parsePersonString(s) {
	const companyMatch = s.match(/\(([^)]+)\)/);
	const nameMatch = s.match(/^([^<(]+)/);
	return {
		name: (nameMatch ? nameMatch[1] : s).trim(),
		company: companyMatch ? companyMatch[1].trim() : undefined
	};
}

/**
 * Extracts the author name from package.json author field.
 * @internal
 * @private
 * @param {object} pkg - The package.json object
 * @returns {string|undefined} The author name or undefined if not found
 */
function getAuthorName(pkg) {
	const a = pkg.author;
	if (!a) return undefined;
	if (typeof a === "string") return parsePersonString(a).name;
	if (typeof a === "object") return a.name?.trim() || undefined;
	return undefined;
}

/**
 * Extracts the author company from package.json author field.
 * @internal
 * @private
 * @param {object} pkg - The package.json object
 * @returns {string|undefined} The author company or undefined if not found
 */
function getAuthorCompany(pkg) {
	const a = pkg.author;
	if (a && typeof a === "object" && a.company && String(a.company).trim()) {
		return String(a.company).trim();
	}
	return undefined;
}

/**
 * Extracts the first contributor from package.json contributors array.
 * @internal
 * @private
 * @param {object} pkg - The package.json object
 * @returns {object|undefined} Object with name and company properties, or undefined if not found
 */
function getFirstContributor(pkg) {
	if (!Array.isArray(pkg.contributors) || pkg.contributors.length === 0) return undefined;
	const c = pkg.contributors[0];
	if (typeof c === "string") return parsePersonString(c);
	if (c && typeof c === "object") {
		return {
			name: c.name?.trim(),
			company: c.company?.trim() || c.organization?.trim()
		};
	}
	return undefined;
}

/**
 * Creates an owner string from package.json author and contributors information.
 * @internal
 * @private
 * @param {object} pkg - The package.json object
 * @returns {string|undefined} Owner string in format "company/author" or just company/author, or undefined
 */
function makeOwnerFromPkg(pkg) {
	const authorName = getAuthorName(pkg);
	const authorCompany = getAuthorCompany(pkg);

	const firstContrib = getFirstContributor(pkg);
	const contribCompany = firstContrib?.company;
	const contribName = firstContrib?.name;

	// company precedence: author.company -> contributors[0].company -> contributors[0].name
	const company = authorCompany || contribCompany || contribName;
	const author = authorName;

	if (company && author) return `${company}/${author}`;
	if (company) return company;
	if (author) return author;

	// final fallbacks
	if (pkg.name && typeof pkg.name === "string") return pkg.name.replace(/^@[^/]+\//, "");
	return path.basename(root);
}

/**
 * Gets a valid year string from CLI input or current date.
 * @internal
 * @private
 * @param {string|undefined} cliYear - Year provided via CLI
 * @returns {string} Four-digit year string
 */
function getYear(cliYear) {
	const y = cliYear && String(cliYear).trim();
	if (y && /^\d{4}$/.test(y)) return y;
	return String(new Date().getFullYear());
}

/**
 * Resolves owner information from CLI input or package.json.
 * @internal
 * @private
 * @async
 * @param {string|undefined} cliOwner - Owner provided via CLI
 * @returns {Promise<string>} Owner string or fallback directory name
 */
async function resolveOwner(cliOwner) {
	if (cliOwner && String(cliOwner).trim()) return String(cliOwner).trim();
	try {
		const pkgRaw = await fs.readFile(path.join(root, "package.json"), "utf8");
		const pkg = JSON.parse(pkgRaw);
		return makeOwnerFromPkg(pkg);
	} catch {
		return path.basename(root);
	}
}

/**
 * Loads and processes the license template file.
 * @internal
 * @private
 * @async
 * @param {string} owner - Owner string to substitute in template
 * @param {string} year - Year string to substitute in template
 * @returns {Promise<string>} Processed license template
 */
async function loadTemplate(owner, year) {
	const tpl = await fs.readFile(licensePath, "utf8");
	return tpl.replaceAll("[{date}]", year).replaceAll("[{owner}]", owner);
}

/**
 * Recursively walks directory tree yielding file paths.
 * @internal
 * @private
 * @async
 * @generator
 * @param {string} dir - Directory to walk
 * @yields {string} File paths found during traversal
 */
async function* walk(dir) {
	const entries = await fs.readdir(dir, { withFileTypes: true });
	for (const d of entries) {
		const p = path.join(dir, d.name);
		if (d.isDirectory()) {
			if (d.name === "node_modules" || d.name === ".git") continue;
			yield* walk(p);
		} else {
			yield p;
		}
	}
}

/**
 * Checks if a file appears to be a text file based on extension.
 * @internal
 * @private
 * @param {string} file - File path to check
 * @returns {boolean} True if file extension indicates text file
 */
function looksTextFile(file) {
	const ext = path.extname(file).toLowerCase();
	return TEXT_EXTS.has(ext);
}

/**
 * Prepend license header to a single file.
 * @internal
 * @private
 * @param {string} file - File path to process
 * @param {string} banner - License banner content
 * @param {string} watermark - One-line version watermark comment (`/*! <pkg> v<version> | Apache-2.0` + comment close).
 * @param {RegExp} watermarkPattern - Anchored pattern matching a previously stamped watermark.
 * @returns {Promise<void>}
 */
async function prependLicenseToFile(file, banner, watermark, watermarkPattern) {
	if (!looksTextFile(file)) return;
	let content = await fs.readFile(file, "utf8");

	const fileExt = path.extname(file).toLowerCase();
	if (fileExt === ".js" || fileExt === ".mjs" || fileExt === ".cjs") {
		// Strip a previously stamped version watermark first (any version, so a re-run
		// re-stamps the current one instead of stacking a second line), then the leading
		// file-header block comment as a fallback for when build:minify skipped (esbuild
		// absent). When esbuild ran, nothing remains to strip — both replaces are no-ops
		// and the header plus watermark are prepended fresh below, which also makes the
		// step idempotent on an already-stamped dist.
		// Anchored to position 0 so only the leading comments are removed — string/template
		// literals and comments elsewhere in the file are never touched.
		content = content.replace(watermarkPattern, "").replace(/^\/\*[\s\S]*?\*\/\s*/, "");
	}

	if (content.includes(APACHE_MARKER)) return;

	let shebang = "";
	if (content.startsWith("#!")) {
		const idx = content.indexOf("\n");
		if (idx !== -1) {
			shebang = content.slice(0, idx + 1);
			content = content.slice(idx + 1);
		} else {
			shebang = content + "\n";
			content = "";
		}
	}

	const EOL = content.includes("\r\n") ? "\r\n" : "\n";

	/**
	 * Wraps banner content in appropriate comment syntax based on file type.
	 * Supports JavaScript, CSS, HTML, JSON, YAML, and Markdown file types with their respective comment styles.
	 * @internal
	 * @private
	 * @param {string} content - Banner content to wrap in comments
	 * @param {string} fileExt - File extension to determine comment syntax (e.g., '.js', '.css', '.html')
	 * @returns {string} Wrapped banner with appropriate comment syntax and proper line endings
	 */
	function wrapBanner(content, fileExt) {
		switch (fileExt) {
			case ".js":
			case ".mjs":
			case ".cjs":
			case ".ts":
			case ".mts":
			case ".cts":
			case ".css":
			case ".scss":
			case ".less":
				return `/*${EOL}${banner.replace(/\r?\n/g, EOL)}${EOL}*/${EOL}${EOL}`;
			case ".html":
			case ".hbs":
				return `<!--${EOL}${banner.replace(/\r?\n/g, EOL)}${EOL}-->${EOL}${EOL}`;
			case ".json":
			case ".jsonc":
			case ".yml":
			case ".yaml":
			case ".md":
				return (
					banner
						.split(/\r?\n/)
						.map((l) => `# ${l}`)
						.join(EOL) +
					EOL +
					EOL
				);
			default:
				// default to /* ... */
				return `/*${EOL}${banner.replace(/\r?\n/g, EOL)}${EOL}*/${EOL}${EOL}`;
		}
	}

	const ext = path.extname(file).toLowerCase();
	const header = wrapBanner(content, ext);
	// The version watermark goes above the Apache header on JavaScript-family files only —
	// it is a `/*! ... */` comment, which JSON (the i18n language packs in dist/) cannot carry.
	const stamped = fileExt === ".js" || fileExt === ".mjs" || fileExt === ".cjs" ? watermark + "\n\n" : "";
	const out = shebang + stamped + header + content;
	await fs.writeFile(file, out, "utf8");
	process.stdout.write(`prepended: ${file}\n`);
}

/**
 * Stamp one JavaScript-family file with the version watermark and the Apache header the build's other files get,
 * with the owner and year resolved the way the command line run resolves them (#2331). A file already carrying the
 * header is re-stamped in place, so running the step twice writes the same bytes.
 * @internal
 * @private
 * @param {string} file - The file to stamp.
 * @returns {Promise<void>}
 */
export async function stampModuleFile(file) {
	const pkg = await loadPackageInfo();
	const owner = await resolveOwner();
	const year = getYear();
	const banner = await loadTemplate(owner, year);
	await prependLicenseToFile(file, banner, makeWatermark(pkg), makeWatermarkPattern(pkg.name));
}

/**
 * Main entry point for the license prepending utility.
 * Processes command line arguments, resolves owner information, and applies license headers
 * to all applicable files in the target directory.
 * @package
 * @async
 * @returns {Promise<void>}
 * @throws {Error} When target directory is not found or file processing fails
 *
 * @example
 * // Run with default settings (targets dist/ directory)
 * await main();
 *
 * @example
 * // Process arguments and run
 * // Command: node tools/prepend-license.mjs --owner "ACME" --year "2024" ./build
 * process.argv = ['node', 'prepend-license.mjs', '--owner', 'ACME', '--year', '2024', './build'];
 * await main();
 */
async function main() {
	const { dir, owner: ownerArg, year: yearArg } = parseArgv(process.argv);
	const targetDir = dir || path.join(root, "dist");

	const stat = await fs.stat(targetDir).catch(() => null);
	if (!stat || !stat.isDirectory()) {
		// A bare checkout has no dist yet (#2675): the step stamps built artifacts, and nothing exists
		// to stamp — say so and succeed instead of failing the chain. Every wired chain (build,
		// build:ci, types:check) runs build:dist first, so a missing directory here only means the step
		// was run standalone before the build.
		console.error(`note: target directory not found: ${targetDir} — nothing to stamp; run the build first`);
		return;
	}

	const owner = await resolveOwner(ownerArg);
	const year = getYear(yearArg);
	const banner = await loadTemplate(owner, year);

	const pkg = await loadPackageInfo();
	const watermark = makeWatermark(pkg);
	const watermarkPattern = makeWatermarkPattern(pkg.name);

	for await (const file of walk(targetDir)) {
		await prependLicenseToFile(file, banner, watermark, watermarkPattern).catch((err) => {
			console.error(`failed: ${file}\n${err.stack || err}`);
		});
	}
}

// The command line run stamps the whole target directory; an import of this file (the framework hashes step stamps
// its own file through `stampModuleFile`) must not run it. Both sides are real paths: the module loader hands
// import.meta.url resolved, while the script was invoked by whatever path reached it, a symlink included (#2337).
let invokedFrom = null;
if (process.argv[1] !== undefined) {
	try {
		invokedFrom = realpathSync(process.argv[1]);
	} catch {
		// Not a file on disk (inline evaluation): not this script's command line run.
	}
}
if (invokedFrom !== null && invokedFrom === fileURLToPath(import.meta.url)) {
	main().catch((err) => {
		console.error(err);
		process.exit(1);
	});
}
