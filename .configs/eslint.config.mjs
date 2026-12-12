/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: .configs/eslint.config.mjs
 *	@Date: 2025-09-09T08:06:19-07:00 (1757430379)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:24:37-08:00 (1796109877)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import js from "@eslint/js";
import globals from "globals";
import json from "@eslint/json";
import markdown from "@eslint/markdown";
import css from "@eslint/css";
import { defineConfig } from "eslint/config";
import capturedIntrinsics from "../tools/ci/eslint-captured-intrinsics.mjs";
import { FILES as CALL_PROMISE_FILES } from "../tools/ci/call-promise-reactions.mjs";

export default defineConfig([
	// Global ignores - applies to all configurations
	{
		ignores: [
			"tmp/**",
			"trash/**",
			"node_modules/**",
			"dist/**",
			"build/**",
			".git/**",
			".configs/**",
			".vscode/**",
			"coverage/**",
			".vitest-coverage-tmp/**",
			// jsdoc2md-generated API reference markdown is a build artifact (like dist/build/coverage
			// above), not hand-authored docs — authoring rules (fenced-code-language, table columns)
			// don't apply. The .cjs/.hbs generator templates in docs/generated/ are still linted.
			"docs/generated/**/*.md",
			"*.min.js",
			"*.min.css",
			"**/package-lock.json",
			// Copy file patterns
			"*copy/",
			"*copy (*)/",
			"*copy */",
			"*copy.*",
			"*copy (*).*",
			"*copy *.*",
			// Additional copy patterns for nested directories
			"**/*copy/",
			"**/*copy (*)/",
			"**/*copy */",
			"**/*copy.*",
			"**/*copy (*).*",
			"**/*copy *.*"
		]
	},
	{
		files: ["**/*.{js,mjs,cjs}"],
		plugins: { js },
		extends: ["js/recommended"],
		rules: {
			"no-unused-vars": [
				"error",
				{
					argsIgnorePattern: "^(_|___.*)$",
					caughtErrorsIgnorePattern: "^(_|___.*)$",
					destructuredArrayIgnorePattern: "^(_|___.*)$",
					varsIgnorePattern: "^(_|___.*)$"
				}
			]
		}
	},
	{ files: ["**/*.js"], languageOptions: { sourceType: "commonjs" } },
	// ESM-syntax `.js` fixtures for #521 (a "type": "module" package and a package with no type field,
	// which Node loads as ESM by syntax detection), and the `.js` ES module a CommonJS leaf requires (#534).
	{
		files: [
			"api_tests/api_test_cjs_js/esm/**/*.js",
			"api_tests/api_test_cjs_js/untypedesm/**/*.js",
			"api_tests/api_test_helper_imports_mixed/lib/esm-plain.js"
		],
		languageOptions: { sourceType: "module" }
	},
	{ files: ["**/*.{js,mjs,cjs}"], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
	// slothlet's own code uses the built-ins helpers/intrinsics took when slothlet loaded (see the rule's file). Every
	// file of src/ is covered, helpers/intrinsics itself included: it reads each global as `globalThis.X`.
	{
		files: ["src/**/*.{js,mjs,cjs}"],
		plugins: { slothlet: capturedIntrinsics },
		rules: {
			"slothlet/captured-intrinsics": "error",
			// The methods built-in values inherit, and the iteration `for…of`, spread and destructuring do: called through
			// the copies helpers/intrinsics took at load. `framesOf` (frame placement, the live runtime) hands out a walk of
			// a stack capture that steps its generator with those copies.
			"slothlet/captured-prototype-methods": ["error", { safeIterators: ["framesOf"] }]
		}
	},
	// The files that hand a call's promise on react to it only as slothlet's own, outside a reviewed list (#745).
	{
		files: CALL_PROMISE_FILES.map((file) => `src/lib/${file}`),
		plugins: { slothlet: capturedIntrinsics },
		rules: { "slothlet/call-promise-reactions": "error" }
	},
	{
		files: ["**/test/**/*test.js"],
		languageOptions: {
			globals: {
				beforeAll: true,
				afterAll: true,
				describe: true,
				it: true,
				expect: true,
				test: true
			}
		}
	},
	{ files: ["**/*.json"], plugins: { json }, language: "json/json", extends: ["json/recommended"] },
	{ files: ["**/*.jsonc"], plugins: { json }, language: "json/jsonc", extends: ["json/recommended"] },
	{ files: ["**/*.json5"], plugins: { json }, language: "json/json5", extends: ["json/recommended"] },
	{
		files: ["**/*.md"],
		plugins: { markdown },
		language: "markdown/gfm",
		extends: ["markdown/recommended"],
		rules: {
			// Disable label reference checking for files with GitHub callouts
			// GitHub alerts like [!NOTE], [!WARNING] are valid syntax but trigger false positives
			"markdown/no-missing-label-refs": "off"
		}
	},
	{ files: ["**/*.css"], plugins: { css }, language: "css/css", extends: ["css/recommended"] }
]);
