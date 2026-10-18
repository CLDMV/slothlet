/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /src/vite/slothlet-vite.mjs
 *	@Date: 2026-10-17T23:12:37-07:00 (1792303957)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T01:00:49-07:00 (1792310449)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The `@cldmv/slothlet-vite` plugin: slothlet's instance rules inside a vite module graph.
 * @module @cldmv/slothlet-vite
 *
 * @description
 * Under Node, slothlet's loader hooks keep each instance's helpers per instance (#518, #534) and serve a file
 * that imports another leaf's file a shim that gates it like `self` (#626). Modules that load through vite —
 * vitest, or a consumer's `import` hook — never reach those hooks; this plugin applies the same rules there.
 *
 * Published separately from `@cldmv/slothlet` and built in lockstep with it: the plugin is a name around the
 * hooks core exports, so the Node loader hooks and the plugin share one implementation.
 */

import { instanceImportsPluginHooks } from "@cldmv/slothlet/helpers/instance-imports";

/**
 * Create the plugin.
 * @returns {import("vite").Plugin} A vite plugin (`name`, `enforce`, `resolveId`, `transform`, `load`).
 * @public
 * @example
 * // vite.config.mjs / vitest.config.mjs
 * import slothletVite from "@cldmv/slothlet-vite";
 * export default defineConfig({ plugins: [slothletVite()] });
 */
export default function slothletVite() {
	return { name: "slothlet-vite", enforce: "pre", ...instanceImportsPluginHooks() };
}
