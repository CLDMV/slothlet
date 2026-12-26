/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/modes-utils.mjs
 *	@Date: 2026-01-24T09:01:33-08:00 (1769274093)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T04:30:43-08:00 (1795869043)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Pure utility functions for mode processing
 * @module @cldmv/slothlet/helpers/modes-utils
 * @internal
 */

import { ComponentBase } from "#factories/component-base";
import { copyForComposition } from "#helpers/composition";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * Mode processing utilities component class
 * @extends ComponentBase
 */
export class ModesUtils extends ComponentBase {
	static slothletProperty = "modesUtils";

	/**
	 * Create a named wrapper for default export functions when they are anonymous.
	 * NOTE: This function is now a pass-through since UnifiedWrapper handles name/length/toString
	 * through its proxy get trap. Wrapping is no longer needed and causes toString mismatches.
	 * @param {Function} fn - Original function.
	 * @param {string} nameHint - Name to apply if fn is anonymous or named "default" (unused).
	 * @returns {Function} Original function unmodified.
	 * @public
	 */
	ensureNamedExportFunction(fn, ____nameHint) {
		// UnifiedWrapper now handles name, length, and toString through proxy get trap
		// No wrapping needed - return original function as-is
		return fn;
	}

	/**
	 * Clone eager-mode module exports to avoid mutating import cache objects.
	 * @param {unknown} value - Value to clone for wrapping
	 * @param {string} mode - Current mode ("eager" or "lazy")
	 * @returns {unknown} Cloned value for eager mode, original otherwise
	 * @public
	 */
	cloneWrapperImpl(value, mode) {
		if (mode !== "eager") {
			return value;
		}
		const clone = copyForComposition(value);
		// Let an origin lookup against the clone resolve to the exported original (#484).
		if (clone !== value) this.slothlet?.handlers?.ownership?.noteClone(clone, value);
		return clone;
	}

	/**
	 * Helper to determine collision mode for ownership conflicts
	 * @param {Object} config - Slothlet configuration
	 * @param {string} collisionContext - Either 'initial' or 'api'
	 * @returns {string} Collision mode from config
	 * @public
	 */
	getOwnershipCollisionMode(config, collisionContext = "initial") {
		return config.api?.collision?.mode?.[collisionContext] || "merge";
	}
}
