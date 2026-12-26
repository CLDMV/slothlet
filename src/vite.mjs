/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/vite.mjs
 *	@Date: 2026-11-16T00:00:00-08:00 (1794816000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T06:00:12-08:00 (1796738412)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `@cldmv/slothlet/vite`: the vite / vitest plugin.
 * @module @cldmv/slothlet/vite
 * @public
 * @description
 * Under vitest slothlet's api files are loaded by vite rather than by Node's own loader. The
 * plugin gives each instance its own copy of every api file, refuses a module's import of slothlet's own files, and
 * records which module loaded which file, so `self`, `context` and permissions work as they do under Node. Its `apply`
 * filter holds it to vitest's own runs, so a config it sits in leaves a plain `vite build` or `vite dev` of an app as
 * it would be without it (#1198).
 *
 * @example
 * // vitest.config.mjs
 * import { defineConfig } from "vitest/config";
 * import { plugin } from "@cldmv/slothlet/vite";
 *
 * export default defineConfig({ plugins: [plugin()] });
 */

export { slothletInstanceImports as plugin } from "#helpers/instance-imports";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
