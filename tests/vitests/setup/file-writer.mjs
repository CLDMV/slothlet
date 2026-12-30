/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/file-writer.mjs
 *	@Date: 2026-12-29T13:28:20-08:00 (1798579700)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T14:05:58-08:00 (1798581958)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Factories for the per-root fixture writers suites re-declared per file.
 * @module tests/vitests/setup/file-writer
 */

import path from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";

/**
 * A writer for fixture files below one root, creating the file's folder first.
 * @param {string} root - The fixture root the paths are below.
 * @returns {(file: string, lines: string[]) => void} The writer for that root.
 */
export function makeFileWriter(root) {
	/**
	 * Write a fixture file, creating its folder.
	 * @param {string} file - Path below the fixture root.
	 * @param {string[]} lines - File contents, one line each.
	 * @returns {void}
	 */
	return function write(file, lines) {
		const target = path.join(root, file);
		mkdirSync(path.dirname(target), { recursive: true });
		writeFileSync(target, lines.join("\n") + "\n");
	};
}

/**
 * A writer for fixture files below one root that assumes the folder exists.
 * @param {string} root - The fixture root the paths are below.
 * @returns {(file: string, lines: string[]) => void} The writer for that root.
 */
export function makeBareFileWriter(root) {
	/**
	 * Write a fixture file into an existing folder.
	 * @param {string} file - Path below the fixture root.
	 * @param {string[]} lines - File contents, one line each.
	 * @returns {void}
	 */
	return function write(file, lines) {
		writeFileSync(path.join(root, file), lines.join("\n") + "\n");
	};
}
