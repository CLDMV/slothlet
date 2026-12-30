/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/ts-compile.mjs
 *	@Date: 2026-12-29T13:49:59-08:00 (1798580999)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T14:06:03-08:00 (1798581963)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared TypeScript program compilation the typegen suites re-declared per file.
 * @module tests/vitests/setup/ts-compile
 */

import path from "node:path";
import ts from "typescript";

/**
 * Type-check files under this checkout's own declarations and answer flattened diagnostics.
 * @param {string[]} files - The entry files.
 * @param {string} resolution - "nodenext" for NodeNext module resolution, anything else for Bundler.
 * @returns {string[]} One message per diagnostic, `file:line text`.
 */
export function compile(files, resolution) {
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
