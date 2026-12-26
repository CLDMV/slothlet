/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/hint-detector.mjs
 *	@Date: 2026-01-20T20:25:54-08:00 (1768969554)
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
 * @fileoverview Hint detection system for providing helpful error hints
 * @module @cldmv/slothlet/helpers/hint-detector
 * @internal
 */

import { ComponentBase } from "#factories/component-base";
import { describeThrown, FunctionMethods, RegExpMethods } from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * Hint detection rules - pattern matching for the cause's message
 * @private
 */
const HINT_RULES = [
	{
		pattern: /does not provide an export named 'reference'/i,
		hintKey: "HINT_REFERENCE_REMOVED"
	},
	{
		pattern: /Cannot find module/i,
		hintKey: "HINT_MODULE_NOT_FOUND"
	},
	{
		pattern: /Unexpected token/i,
		hintKey: "HINT_SYNTAX_ERROR"
	}
];

/**
 * Hint detection for providing helpful error hints
 * @class HintDetector
 * @extends ComponentBase
 * @package
 */
export class HintDetector extends ComponentBase {
	static slothletProperty = "hintDetector";

	/**
	 * Detect appropriate hint key based on error
	 * @param {Error} error - The original error
	 * @param {string} errorCode - The SlothletError code
	 * @returns {string|undefined} Hint key for i18n translation, or undefined
	 * @public
	 */
	detectHint(error, errorCode) {
		// If there is a cause, check pattern rules first
		if (error) {
			const errorMessage = describeThrown(error);
			for (let ofIndex = 0, ofList = HINT_RULES; ofIndex < ofList.length; ofIndex++) {
				const rule = ofList[ofIndex];
				if (RegExpMethods.exec(rule.pattern, errorMessage) !== null) {
					return rule.hintKey;
				}
			}
		}

		// Convention: CONTEXT_NOT_FOUND → HINT_CONTEXT_NOT_FOUND
		// Returns hint key even if it doesn't exist in translations (error system will check)
		return `HINT_${errorCode}`;
	}
}

// Backwards-compatible standalone export
const hintDetectorInstance_standalone = new HintDetector();
export const detectHint = FunctionMethods.bind(hintDetectorInstance_standalone.detectHint, hintDetectorInstance_standalone);
