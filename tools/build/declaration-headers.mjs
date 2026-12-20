/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tools/build/declaration-headers.mjs
 *	@Date: 2026-12-15T05:05:17-08:00 (1797339917)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-15T05:07:27-08:00 (1797340047)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Stamp and check the file headers of the shipped type declarations (#1007).
 * @module @cldmv/slothlet/tools/build/declaration-headers
 * @internal
 * @description
 * The published declarations are generated: `build:typestubs` writes the consumer-facing stubs
 * under `types/stub/`, and `build:subpackages` carves `@cldmv/slothlet-types` under
 * `dist-packages/slothlet-types/`. Neither carried headers, so the packages shipped bare — and
 * the few declarations tsc copies a source header into name the `.mjs` source and the wrong
 * package. This module runs fix-headers over each staged tree (so `@Filename` and `@Project`
 * match the layout the package ships in) and checks the result, failing the build when a shipped
 * declaration has no header or the wrong `@Filename` / `@Project`.
 *
 * The headers must say what the SHIPPED path is, per package:
 *
 * - `@cldmv/slothlet-types` (staged at `dist-packages/slothlet-types/`): `@Project` is
 *   `@cldmv/slothlet-types` and `@Filename` is the path inside the package
 *   (`lib/runtime/runtime.d.mts`, `index.d.mts`).
 * - `@cldmv/slothlet` core stubs (staged at `types/stub/`): `@Project` is `@cldmv/slothlet` and
 *   `@Filename` carries the `types/stub/` prefix.
 *
 * The stamp pass is fix-headers itself, so the headers it writes follow the repo's
 * `.configs/fix-headers.json` (identity, copyright, layout) and only the project/filename values
 * are pinned per tree. The check pass is a direct field comparison, so a build fails on exactly
 * what the issue demands regardless of fix-headers' own edit detection.
 *
 * @example
 * // end of build:typestubs (stubs) / build:subpackages (the types package):
 * await stampDeclarationTrees({ projectRoot, configFile, trees: [{ dir: stubDir, project: "@cldmv/slothlet" }] });
 * checkDeclarationTrees({ projectRoot, trees: [{ dir: stubDir, project: "@cldmv/slothlet", filenamePrefix: "types/stub" }] });
 */

import fs from "node:fs";
import path from "node:path";
import { fixHeaders } from "@cldmv/fix-headers";

/**
 * One staged tree of shipped declarations.
 * @typedef {Object} DeclarationTree
 * @property {string} dir - Absolute path of the staged tree (`dist-packages/slothlet-types`, `types/stub`).
 * @property {string} project - The `@Project` value every declaration in the tree must carry.
 * @property {string} [filenamePrefix] - Path prefix `@Filename` carries on top of the path inside
 *   the tree; empty for a package staged at its own root, `types/stub` for the core stubs.
 * @internal
 */

/**
 * Collect the `.d.mts` files of a staged tree, relative paths, POSIX separators.
 * @internal
 * @param {string} dir - The tree's root directory.
 * @returns {string[]} Relative declaration paths, in sorted order.
 */
function declarationPaths(dir) {
	const out = [];
	const walk = (current) => {
		for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
			const full = path.join(current, entry.name);
			if (entry.isDirectory()) {
				walk(full);
				continue;
			}
			if (entry.isFile() && entry.name.endsWith(".d.mts")) out.push(path.relative(dir, full));
		}
	};
	walk(dir);
	return out.sort();
}

/**
 * A header field line, in the format fix-headers writes: tab-indented `@Tag: value` inside a
 * block comment (` *\t@Project: …`). Prose never carries this shape, so it identifies header
 * field lines unambiguously.
 * @internal
 */
const FIELD_LINE = /\t@(?:Project|Filename):/;

/**
 * Whether a block carries both header field tags — the shape of a real file header, copied or
 * written. Blocks quoting a single tag alone (a doc example) are not headers.
 * @internal
 * @param {{ lines: string[] }} block - The block to test.
 * @returns {boolean} True when the block carries both a `@Project:` and a `@Filename:` field line.
 */
function isHeaderLike(block) {
	return block.lines.some((l) => l.includes("\t@Project:")) && block.lines.some((l) => l.includes("\t@Filename:"));
}

/**
 * The block comments of a file, in order: maximal runs from an opening `/**` line to the first
 * line carrying the comment's closing mark anywhere on it — the same rule the language itself
 * applies, so a block whose closer is attached to the end of a prose line ends there and the
 * declarations after it are never swallowed into it. Generated declarations carry only block
 * comments; line comments (`// AUTO-GENERATED …`) hold no field lines and are not blocks.
 * @internal
 * @param {string[]} lines - The file's lines.
 * @returns {Array<{ index: number, start: number, end: number, lines: string[] }>} One entry per
 *   block, with its ordinal, its start/end line indexes and its lines.
 */
function commentBlocks(lines) {
	const blocks = [];
	for (let i = 0; i < lines.length; i++) {
		const trimmed = lines[i].trimStart();
		if (!trimmed.startsWith("/*")) continue;
		let end = i;
		if (!trimmed.includes("*/")) {
			while (end < lines.length && !lines[end].includes("*/")) end++;
		}
		blocks.push({ index: blocks.length, start: i, end, lines: lines.slice(i, end + 1) });
		i = end;
	}
	return blocks;
}

/**
 * Read a header field's value out of a comment block, in the format fix-headers writes.
 * @internal
 * @param {{ lines: string[] }} block - The comment block to read.
 * @param {string} tag - The field tag, e.g. `@Project`.
 * @returns {string|undefined} The field's value, or undefined when the tag is absent.
 */
function headerField(block, tag) {
	const line = block.lines.find((l) => l.includes(`\t${tag}:`));
	return line === undefined ? undefined : line.split(`${tag}:`)[1].trim();
}

/**
 * Remove the stale header blocks of a declaration: tsc copies a source's header into the
 * `.d.mts` it emits, and when imports precede the documented declarations that copy lands
 * mid-file (the shape `types/src/lib/helpers/intrinsics.d.mts` carries) — a second header
 * naming the `.mjs` source and the wrong package, exactly what the issue cites. fix-headers
 * only recognizes the header at the top of the file, so the stamp pass removes these itself.
 * Only blocks carrying BOTH field tags are removed: a block that merely mentions one tag in
 * prose is left alone. The residual trade-off: a doc block quoting a full header (both tags) is
 * shape-identical to a stale copy and is removed too — the generated corpus carries none today,
 * and a doc example belongs in the source's own docs, not in a shipped declaration.
 * @internal
 * @param {string} text - The file text.
 * @returns {{ text: string, stripped: number }} The text without its stale header blocks, and
 *   how many blocks were removed.
 */
function stripStaleBlocks(text) {
	const lines = text.split("\n");
	const blocks = commentBlocks(lines);
	const leading = blocks.find((b) => b.lines.some((l) => FIELD_LINE.test(l)));
	if (!leading) return { text, stripped: 0 };
	const stale = blocks.filter((b) => b.index > leading.index && isHeaderLike(b));
	if (!stale.length) return { text, stripped: 0 };
	const drop = new Set();
	for (const block of stale) {
		for (let i = block.start; i <= block.end; i++) drop.add(i);
		// Collapse the blank line a removal would double: block surrounded by blanks on both sides.
		if (block.start > 0 && lines[block.start - 1].trim() === "" && lines[block.end + 1] !== undefined && lines[block.end + 1].trim() === "") {
			drop.add(block.end + 1);
		}
	}
	return { text: lines.filter((_, i) => !drop.has(i)).join("\n"), stripped: stale.length };
}

/**
 * Stamp the file headers of staged declaration trees with fix-headers, then strip the stale
 * header blocks fix-headers cannot see (mid-file tsc-copied source headers). Runs once per
 * tree, with the tree's `@Project` pinned so the staged package's own manifest layout cannot
 * drift it. Files whose headers are already current are left untouched, so a re-run over an
 * unchanged tree stamps nothing.
 * @internal
 * @param {Object} options - The run options.
 * @param {string} options.projectRoot - The repo root: fix-headers' working directory.
 * @param {string} options.configFile - The fix-headers config file (`.configs/fix-headers.json`).
 * @param {DeclarationTree[]} options.trees - The staged trees to stamp.
 * @returns {Promise<{ stamped: number, stripped: number }>} How many files got a new or changed
 *   header, and how many stale header blocks were removed.
 */
export async function stampDeclarationTrees({ projectRoot, configFile, trees }) {
	let stamped = 0;
	let stripped = 0;
	for (const tree of trees) {
		const result = await fixHeaders({
			cwd: projectRoot,
			configFile,
			input: [tree.dir],
			projectName: tree.project
		});
		stamped += result.filesUpdated;
		for (const rel of declarationPaths(tree.dir)) {
			const file = path.join(tree.dir, rel);
			const clean = stripStaleBlocks(fs.readFileSync(file, "utf8"));
			if (clean.stripped) {
				fs.writeFileSync(file, clean.text);
				stripped += clean.stripped;
			}
		}
	}
	return { stamped, stripped };
}

/**
 * Check the file headers of staged declaration trees, failing the build when a shipped
 * declaration has no header, the wrong `@Filename` / `@Project`, or a stale second header block
 * below the top one.
 * @internal
 * @param {Object} options - The check options.
 * @param {string} options.projectRoot - The repo root, for relative paths in the error message.
 * @param {DeclarationTree[]} options.trees - The staged trees to check.
 * @returns {void}
 * @throws {Error} One violation per offending declaration, named by its path in the tree.
 */
export function checkDeclarationTrees({ projectRoot, trees }) {
	const violations = [];
	for (const tree of trees) {
		for (const rel of declarationPaths(tree.dir)) {
			const text = fs.readFileSync(path.join(tree.dir, rel), "utf8");
			const expected = tree.filenamePrefix ? `${tree.filenamePrefix}/${rel.split(path.sep).join("/")}` : rel.split(path.sep).join("/");
			const blocks = commentBlocks(text.split("\n"));
			const leading = blocks.find((b) => b.lines.some((l) => FIELD_LINE.test(l)));
			if (!leading) {
				violations.push(`${rel}: no header`);
				continue;
			}
			const project = headerField(leading, "@Project");
			const filename = headerField(leading, "@Filename");
			if (project !== tree.project || filename !== expected) {
				violations.push(`${rel}: @Project: ${project ?? "(none)"} / @Filename: ${filename ?? "(none)"} — expected @Project: ${tree.project} / @Filename: ${expected}`);
			}
			for (const block of blocks.filter((b) => b.index > leading.index && isHeaderLike(b))) {
				const staleProject = headerField(block, "@Project") ?? "(none)";
				const staleFilename = headerField(block, "@Filename") ?? "(none)";
				violations.push(`${rel}: stale header block at line ${block.start + 1} (@Project: ${staleProject} / @Filename: ${staleFilename}) — a tsc-copied source header the stamp pass must strip`);
			}
		}
	}
	if (violations.length) {
		throw new Error(
			`shipped declaration headers are wrong (run the build's declaration header pass):\n  ` +
				violations.join("\n  ") +
				`\n  (under ${trees.map((t) => path.relative(projectRoot, t.dir)).join(", ")})`
		);
	}
}
