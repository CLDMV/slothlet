/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/processors/type-generator.mjs
 *	@Date: 2026-02-14T18:14:33-08:00 (1771121673)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T07:18:55-08:00 (1796570335)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview TypeScript declaration file (.d.ts) generation
 * @module @cldmv/slothlet/processors/type-generator
 * @internal
 */

import * as nodeFs from "fs";
import * as nodePath from "path";
import { SlothletError } from "#errors";
import { internals as unifiedWrapperInternals } from "#handlers/unified-wrapper";
import { isFrameworkReservedKey } from "#helpers/reserved-keys";
import { docLinesFor } from "#processors/type-docs";
import { isRuntimeAssigned } from "#processors/type-runtime-assignments";
import {
	ArrayMethods,
	Arrays,
	Boolean,
	concatLists,
	copyList,
	Date,
	DateMethods,
	filterList,
	JSON,
	listPush,
	Map,
	mapList,
	Objects,
	RegExpMethods,
	regExpReplace,
	Set,
	setFrom,
	setToArray,
	SetMethods,
	splitText,
	StringMethods
} from "#helpers/intrinsics";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// Node's built-ins, as slothlet loaded: frozen copies of their members (see helpers/platform), so code that replaces one
// on Node's module object later does not run here.
const fs = Objects.freeze({ ...nodeFs });
const path = Objects.freeze({ ...nodePath });
const { resolveWrapper, rootFileOf } = unifiedWrapperInternals("lib/processors/type-generator");

/**
 * Root keys the framework owns: typed by `SlothletAPI` (extended below), never by the generated interface.
 * @type {Set<string>}
 * @private
 */
const FRAMEWORK_ROOT_KEYS = setFrom(["slothlet", "shutdown", "destroy"]);

/**
 * Identifier test for an unquoted interface member name.
 * @type {RegExp}
 * @private
 */
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/**
 * Generate TypeScript declaration file for a Slothlet API
 * @param {object} api - The loaded Slothlet API (a live, composed instance)
 * @param {object} options - Generation options
 * @param {string} options.output - Output file path for .d.ts
 * @param {string} options.interfaceName - Name of the interface to generate
 * @param {boolean} [options.includeDocumentation=true] - Copy each member's JSDoc from its originating export
 *   (description, `@param`, `@returns`, `@deprecated`, `@example`) onto the generated member, so hovering
 *   `api.x.y` or `self.x.y` shows the leaf's documentation. `false` leaves members without it. The comment that
 *   explains an `unknown` member (one with no module origin) is emitted either way.
 * @param {boolean} [options.augmentRuntime=true] - Extend `SlothletSelf` from `@cldmv/slothlet/runtime`
 *   with the generated interface, so an imported `self` is typed as the api. Turn it off when several
 *   generated interfaces live in one TypeScript program and only one of them should type `self`.
 * @returns {Promise<{output: string, filePath: string}>} Generated declaration and output path
 * @public
 *
 * @description
 * Every member references the export slothlet actually placed there — `typeof import("<leaf>")["k"]` —
 * read from the ownership records' module origin (#484), so the declaration carries each leaf's own
 * type (JSDoc, TypeScript, CommonJS alike) instead of a signature guessed from its file's syntax. A
 * namespace becomes a nested object of its members; a callable namespace intersects its function's
 * type with the members merged onto it; a member with no module origin is `unknown`, with a comment.
 */
export async function generateTypes(api, options) {
	if (!options.output) {
		throw new SlothletError("INVALID_CONFIG", {
			option: "types.output",
			expected: "a string output path",
			value: options.output
		});
	}

	if (!options.interfaceName) {
		throw new SlothletError("INVALID_CONFIG", {
			option: "types.interfaceName",
			expected: "a string interface name",
			value: options.interfaceName
		});
	}

	const outputPath = path.resolve(options.output);
	const outputDir = path.dirname(outputPath);

	const context = {
		ownership: findOwnership(api),
		routineNames: findRoutineNames(api),
		outputDir,
		docs: options.includeDocumentation !== false ? new Map() : null,
		// Per-generation scan of the leaves' sources for members their modules assign onto their exports at
		// runtime (#975): filePath → dotted export path → assigned member keys, or `null` for a file that
		// could not be read.
		assignments: new Map()
	};

	// Describe the api, then render it.
	const members = describeMembers(api, "", context, new Set());
	const declaration = generateDeclaration(members, options, rootCallType(api, context), rootCallDocs(api, context));

	// Ensure the output directory exists. mkdir with recursive:true is idempotent
	// and never throws when the directory already exists, so no existsSync pre-check
	// is needed (avoids a TOCTOU window / CWE-367).
	fs.mkdirSync(outputDir, { recursive: true });

	fs.writeFileSync(outputPath, declaration, "utf8");

	return {
		output: declaration,
		filePath: outputPath
	};
}

/**
 * The type of the api root's function when the root is one (#803): its root file's default export, as a member's type
 * is its export's. `api()` and a module's `self()` call it.
 * @param {*} api - The composed api.
 * @param {object} context - Shared generation state (`ownership`, `outputDir`).
 * @returns {string|null} The type expression, or `null` for an object root (or a root with no module file).
 * @private
 */
function rootCallType(api, context) {
	if (typeof api !== "function" || !context.ownership) return null;
	// The ownership found above is this instance's, and a callable root comes only from the base load's single root file, whose
	// path is noted as it loads (inline exports come only through api.add, at a path of their own): the null arms guard an
	// api built some other way.
	const instance = findInstance(api);
	const filePath = instance ? rootFileOf(instance) : /* v8 ignore next */ null;
	return filePath ? originType({ filePath, exportPath: ["default"] }, context) : /* v8 ignore next */ null;
}

/**
 * The JSDoc of the api root's function (its root file's default export), when documentation is on.
 * @param {*} api - The composed api.
 * @param {object} context - Shared generation state (`ownership`, `docs`).
 * @returns {string[]|null} The comment lines, or `null`.
 * @private
 */
function rootCallDocs(api, context) {
	if (!context.docs || typeof api !== "function" || !context.ownership) return null;
	// The ownership found above is this instance's, and a callable root comes only from the base load's single root file, whose
	// path is noted as it loads (inline exports come only through api.add, at a path of their own): the null arms guard an
	// api built some other way.
	const instance = findInstance(api);
	const filePath = instance ? rootFileOf(instance) : /* v8 ignore next */ null;
	return filePath ? docLinesFor({ filePath, exportPath: ["default"] }, context.docs) : /* v8 ignore next */ null;
}

/**
 * The JSDoc lines for a node's origin, when documentation is on.
 * @param {object|null} origin - The node's ownership origin.
 * @param {object} context - Shared generation state (`docs` is the per-run file cache, or `null` when off).
 * @returns {string[]|null} The comment lines, or `null`.
 * @private
 */
function nodeDocs(origin, context) {
	return context.docs ? docLinesFor(origin, context.docs) : null;
}

/**
 * Find the ownership records behind a composed api by resolving any of its wrapper-backed members.
 * @param {*} api - The composed api.
 * @returns {object|null} The instance's `OwnershipManager`, or `null` for a value slothlet did not compose.
 * @private
 */
function findOwnership(api) {
	const inner = findInstance(api);
	return inner?.handlers?.ownership ?? null;
}

/**
 * Find the Slothlet instance behind a composed api (through the first wrapper-backed member).
 * @param {*} api - The composed api.
 * @returns {object|null} The instance, or `null`.
 * @private
 */
function findInstance(api) {
	if (!api || (typeof api !== "object" && typeof api !== "function")) return null;
	for (let ofIndex = 0, ofList = Objects.keys(api); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (SetMethods.has(FRAMEWORK_ROOT_KEYS, key)) continue;
		const wrapper = resolveWrapper(api[key]);
		if (wrapper?.____slothlet) return wrapper.____slothlet;
	}
	return null;
}

/**
 * The instance's configured routine names — their root slots hold the framework's routine cascade.
 * @param {*} api - The composed api.
 * @returns {Set<string>} Routine names (empty when unknown).
 * @private
 */
function findRoutineNames(api) {
	const routines = findInstance(api)?.config?.routines?.entries;
	return setFrom(
		Arrays.isArray(routines)
			? filterList(
					mapList(routines, (routine) => routine?.name),
					Boolean
				)
			: []
	);
}

/**
 * Describe the members of one api level.
 * @param {*} value - The level (the root api, or a namespace).
 * @param {string} apiPath - Dotted path of `value` ("" at the root).
 * @param {object} context - Shared generation state (`ownership`, `routineNames`, `outputDir`).
 * @param {Set<*>} ancestors - Values on the current descent path (cycle guard).
 * @param {boolean} [runtime=false] - The level sits under a member assigned at runtime, so its members are
 *   typed from the values they hold, not from any export reference.
 * @returns {Array<{key: string, type: string, comment: (string|null), docs?: (string[]|null)}>} One entry per member.
 * @private
 */
function describeMembers(value, apiPath, context, ancestors, runtime = false) {
	if (!value || (typeof value !== "object" && typeof value !== "function")) {
		return [];
	}
	// A node is guarded by what it is AND by the value a wrapper fronts for it. A cycle can reach the
	// walk again through a fresh wrapper at every level (an array holding itself: each level's read of
	// the element builds a new wrapper, so the wrapper identity never repeats and only the fronted value
	// does — #1169), so the guard keys on both.
	const guarded = cycleGuardKeys(value);
	for (let ofIndex = 0; ofIndex < guarded.length; ofIndex++) {
		if (SetMethods.has(ancestors, guarded[ofIndex])) return [];
	}
	for (let ofIndex = 0; ofIndex < guarded.length; ofIndex++) {
		SetMethods.add(ancestors, guarded[ofIndex]);
	}
	try {
		const members = [];
		for (let ofIndex = 0, ofList = Objects.keys(value); ofIndex < ofList.length; ofIndex++) {
			const key = ofList[ofIndex];
			// Skip the framework's reserved names and its own root surface (typed by SlothletAPI). A module's
			// `_`/`__`-prefixed export is a member of the api like any other, so it is typed.
			if (isFrameworkReservedKey(key) || (apiPath === "" && SetMethods.has(FRAMEWORK_ROOT_KEYS, key))) {
				continue;
			}
			const childPath = apiPath ? `${apiPath}.${key}` : key;
			listPush(members, { key, ...describeNode(value[key], childPath, context, ancestors, runtime) });
		}
		return members;
	} finally {
		for (let ofIndex = 0; ofIndex < guarded.length; ofIndex++) {
			SetMethods.delete(ancestors, guarded[ofIndex]);
		}
	}
}

/**
 * The values a cycle guard keys a node on: the node itself, plus the value a wrapper fronts for it when
 * that is a different object.
 * @param {*} value - The node (the api root, a member read through the api, or a plain value).
 * @returns {Array<*>} The guard keys (one or two).
 * @private
 *
 * @example
 * cycleGuardKeys(api.loop.items); // [itemsWrapperProxy, theExportedArray]
 */
function cycleGuardKeys(value) {
	const fronted = resolveWrapper(value)?.____slothletInternal?.impl;
	return fronted != null && fronted !== value ? [value, fronted] : [value];
}

/**
 * Describe one api node as a TypeScript type expression.
 * @param {*} value - The node's live value.
 * @param {string} apiPath - Dotted api path of the node.
 * @param {object} context - Shared generation state.
 * @param {Set<*>} ancestors - Cycle guard.
 * @param {boolean} [runtime=false] - The node sits under a member assigned at runtime, so it is typed from
 *   the values it holds, not from any export reference.
 * @returns {{type: string, comment: (string|null), docs: (string[]|null)}} The type, plus a comment when it needs
 *   one and the export's JSDoc lines when documentation is on.
 * @private
 */
function describeNode(value, apiPath, context, ancestors, runtime = false) {
	const origin = runtime ? null : (context.ownership?.getOrigin(apiPath) ?? null);
	// The runtime-assignment judgement can see past a missing record through the export the member's
	// parent came from — a null or undefined value has no identity to register, and a value-less entry
	// carries no export path (#975). The judgement alone borrows that origin: the member's own type
	// stays what the record holds, so a member the leaf never assigned is `unknown` with its note, not
	// an export reference TypeScript cannot resolve.
	let judged = origin;
	if (!runtime && (!judged || !judged.exportPath) && StringMethods.indexOf(apiPath, ".") !== -1) {
		const parent = context.ownership?.getOrigin(StringMethods.slice(apiPath, 0, StringMethods.lastIndexOf(apiPath, "."))) ?? null;
		if (parent?.exportPath) {
			judged = {
				filePath: parent.filePath,
				exportPath: concatLists(parent.exportPath, [StringMethods.slice(apiPath, StringMethods.lastIndexOf(apiPath, ".") + 1)])
			};
		}
	}
	if (runtime || isRuntimeAssigned(judged, context.assignments, context.ownership)) {
		// A member the module assigned onto its export after the literal that declares it (#975): the
		// export's declared type does not describe it — TypeScript does not expand a `const` object
		// binding with later property assignments — so `typeof import(…)["settings"]["b"]` would not
		// even resolve. The member is typed from the value it holds instead.
		const fromValue = runtimeValueType(value, apiPath, context, ancestors);
		if (fromValue) return { type: fromValue, comment: null };
		return {
			type: "unknown",
			comment: "Assigned onto the export at runtime: not part of its declared type, and its value carries no type of its own."
		};
	}
	const base = originType(origin, context);
	const isComposite = (typeof value === "object" && value !== null) || typeof value === "function";

	if (!base) {
		// The root slot of a configured routine holds the framework's routine cascade: it forwards its
		// arguments to every contribution and resolves to their result(s).
		if (StringMethods.indexOf(apiPath, ".") === -1 && typeof value === "function" && SetMethods.has(context.routineNames, apiPath)) {
			return { type: "(...args: unknown[]) => Promise<unknown>", comment: `Routine cascade: runs every \`${apiPath}\` contribution.` };
		}
		const children = isComposite ? describeMembers(value, apiPath, context, ancestors, runtime) : [];
		if (children.length > 0) {
			const comment = typeof value === "function" ? "Callable with no module origin: only its members are typed." : null;
			return { type: renderObject(children, 1), comment };
		}
		return { type: "unknown", comment: noOriginReason(origin) };
	}

	// A member the base type already describes (it is that export's own property) is not repeated;
	// the rest — members merged onto an export from elsewhere, or assigned onto it at runtime — are
	// added to it.
	const children = isComposite ? describeMembers(value, apiPath, context, ancestors, runtime) : [];
	const extra = filterList(children, (child) => !isCoveredBy(origin, context.ownership.getOrigin(`${apiPath}.${child.key}`), context));
	const docs = nodeDocs(origin, context);
	if (extra.length === 0) {
		return { type: base, comment: null, docs };
	}
	if (typeof value === "function") {
		return { type: `${base} & ${renderObject(extra, 1)}`, comment: null, docs };
	}
	// A plain object export whose members were partly replaced or extended: drop the replaced keys from
	// the export's type so the placed values win, rather than intersecting two conflicting types.
	const omitted = ArrayMethods.join(
		mapList(extra, (child) => JSON.stringify(child.key)),
		" | "
	);
	return { type: `Omit<${base}, ${omitted}> & ${renderObject(extra, 1)}`, comment: null, docs };
}

/**
 * The type of a value a module assigned onto its export at runtime, when the value itself gives one: a
 * primitive widens to its language type, and a plain object or an array of them renders from its
 * members. Anything else (a function, a class instance, a `Map`, …) carries no type to copy — the
 * caller emits `unknown` for it.
 * @param {*} value - The assigned value.
 * @param {string} apiPath - Dotted api path of the value.
 * @param {object} context - Shared generation state.
 * @param {Set<*>} ancestors - Cycle guard.
 * @returns {string|null} The type expression, or `null` when the value gives none.
 * @private
 */
function runtimeValueType(value, apiPath, context, ancestors) {
	if (value === null) return "null";
	switch (typeof value) {
		case "number":
			return "number";
		case "string":
			return "string";
		case "boolean":
			return "boolean";
		case "undefined":
			return "undefined";
		case "bigint":
			return "bigint";
		case "symbol":
			return "symbol";
	}
	if (Arrays.isArray(value)) {
		// An array holding itself: the walk reaches it again through a fresh element wrapper at every
		// level, so the guard keys on the array the wrapper fronts as well as on the wrapper (#1169).
		const guarded = cycleGuardKeys(value);
		for (let ofIndex = 0; ofIndex < guarded.length; ofIndex++) {
			if (SetMethods.has(ancestors, guarded[ofIndex])) return "unknown";
		}
		for (let ofIndex = 0; ofIndex < guarded.length; ofIndex++) {
			SetMethods.add(ancestors, guarded[ofIndex]);
		}
		try {
			// An element the declaration can name with a single-line type is kept (a primitive, an array of
			// primitives); a plain object renders across lines, which a union cannot carry, so it is
			// `unknown`.
			const kinds = setFrom(
				filterList(
					mapList(value, (element) => {
						const type = runtimeValueType(element, apiPath, context, ancestors);
						return type && StringMethods.indexOf(type, "\n") === -1 ? type : "unknown";
					}),
					Boolean
				)
			);
			if (kinds.size === 0 || SetMethods.has(kinds, "unknown")) return "unknown[]";
			const union = ArrayMethods.join(setToArray(kinds), " | ");
			return kinds.size === 1 ? `${union}[]` : `(${union})[]`;
		} finally {
			for (let ofIndex = 0; ofIndex < guarded.length; ofIndex++) {
				SetMethods.delete(ancestors, guarded[ofIndex]);
			}
		}
	}
	if (isPlainObject(value)) {
		return renderObject(describeMembers(value, apiPath, context, ancestors, true), 1);
	}
	return null;
}

/**
 * Whether a value is a plain object: created by an object literal, or with no prototype.
 * @param {*} value - The value.
 * @returns {boolean} True for a plain object.
 * @private
 */
function isPlainObject(value) {
	// A value that passes the object check here is always truthy, so `!value` covers `undefined` and
	// `null` together with the non-objects.
	if (!value || typeof value !== "object") return false;
	const prototype = Objects.getPrototypeOf(value);
	return prototype === Objects.prototype || prototype === null;
}

/**
 * Whether a child's origin is exactly the parent export's own property of the same name, and not one
 * the module assigned onto the export at runtime (#975) — that one is not part of the export's
 * declared type, so the parent's reference does not describe it.
 * @param {object} parentOrigin - The parent node's origin (with an exportPath).
 * @param {object|null} childOrigin - The child's origin.
 * @param {object} context - Shared generation state (`assignments`, `ownership`).
 * @returns {boolean} True when the parent's type already describes the child.
 * @private
 */
function isCoveredBy(parentOrigin, childOrigin, context) {
	if (!childOrigin?.exportPath || childOrigin.filePath !== parentOrigin.filePath) return false;
	const parentPath = parentOrigin.exportPath;
	const childPath = childOrigin.exportPath;
	const covered =
		childPath.length === parentPath.length + 1 && ArrayMethods.every(parentPath, (segment, index) => segment === childPath[index]);
	return covered && !isRuntimeAssigned(childOrigin, context.assignments, context.ownership);
}

/**
 * Explain why a node is typed `unknown`.
 * @param {object|null} origin - The node's ownership origin, if any.
 * @returns {string} The explanation.
 * @private
 */
function noOriginReason(origin) {
	if (!origin) {
		return "No module origin: slothlet holds no ownership record for this member.";
	}
	return "No module origin: not an export of a module file (a runtime assignment, in-memory api.add() exports, or a slothlet-created value).";
}

/**
 * The `typeof import(...)` type of a node's originating export.
 * @param {object|null} origin - Ownership origin (`filePath` + `exportPath`).
 * @param {object} context - Shared generation state (`outputDir`, `ownership`).
 * @returns {string|null} The type expression, or `null` when the node has no module origin.
 * @private
 */
function originType(origin, context) {
	if (!origin?.exportPath || !origin.filePath) return null;
	let segments = origin.exportPath;
	// A CommonJS module's exports ARE `module.exports`; the loader exposes that object as `default`, but
	// TypeScript types `import("x.cjs")` itself as `module.exports` (its `["default"]` is not the same
	// type under NodeNext or Bundler), so the leading `default` segment is dropped.
	if (segments[0] === "default" && context.ownership.isCommonJSModule(origin.filePath)) {
		segments = copyList(segments, 1);
	}
	const access = ArrayMethods.join(
		mapList(segments, (segment) => `[${JSON.stringify(segment)}]`),
		""
	);
	return `typeof import(${JSON.stringify(importSpecifier(origin.filePath, context.outputDir))})${access}`;
}

/**
 * A relative import specifier from the generated file's directory to a leaf file, with the extension a
 * TypeScript import names at runtime (`.ts`→`.js`, `.mts`→`.mjs`, `.cts`→`.cjs`), so NodeNext and
 * Bundler resolution both find the source.
 * @param {string} filePath - Absolute leaf path.
 * @param {string} outputDir - Absolute directory of the generated file.
 * @returns {string} POSIX relative specifier starting with `./` or `../`.
 * @private
 */
function importSpecifier(filePath, outputDir) {
	let relative = ArrayMethods.join(splitText(path.relative(outputDir, filePath), path.sep), "/");
	if (!StringMethods.startsWith(relative, ".")) relative = `./${relative}`;
	return regExpReplace(
		/\.tsx$/,
		regExpReplace(/\.(m|c)?ts$/, relative, (____match, kind) => `.${kind ?? ""}js`),
		".jsx"
	);
}

/**
 * Render members as an object type literal.
 * @param {Array<{key: string, type: string, comment: (string|null), docs?: (string[]|null)}>} members - Members to render.
 * @param {number} indent - Indentation depth of the members.
 * @returns {string} The object type (`{ ... }`).
 * @private
 */
function renderObject(members, indent) {
	const lines = ["{"];
	renderMembers(members, indent, lines);
	listPush(lines, `${StringMethods.repeat("\t", indent - 1)}}`);
	return ArrayMethods.join(lines, "\n");
}

/**
 * Append rendered members to `lines`, nesting object types one level deeper.
 * @param {Array<{key: string, type: string, comment: (string|null), docs?: (string[]|null)}>} members - Members to render.
 * @param {number} indent - Indentation depth.
 * @param {string[]} lines - Output lines.
 * @returns {void}
 * @private
 */
function renderMembers(members, indent, lines) {
	const pad = StringMethods.repeat("\t", indent);
	for (let ofIndex = 0, ofList = members; ofIndex < ofList.length; ofIndex++) {
		const { key, type, comment, docs } = ofList[ofIndex];
		if (docs) renderDocBlock(docs, comment, pad, lines);
		else if (comment) listPush(lines, `${pad}/** ${comment} */`);
		const name = RegExpMethods.exec(IDENTIFIER, key) !== null ? key : JSON.stringify(key);
		// Nested object literals were rendered at depth 1; re-indent them to this member's depth.
		const reindented = ArrayMethods.join(splitText(type, "\n"), `\n${pad}`);
		listPush(lines, `${pad}${name}: ${reindented};`);
	}
}

/**
 * Append a JSDoc block: the copied documentation lines, then the generator's own note when the member has one.
 * @param {string[]} docs - Comment content lines (already escaped).
 * @param {string|null} note - The generator's comment for the member, if any.
 * @param {string} pad - Indentation.
 * @param {string[]} lines - Output lines.
 * @returns {void}
 * @private
 */
function renderDocBlock(docs, note, pad, lines) {
	const content = note ? concatLists(docs, ["", note]) : docs;
	if (content.length === 1) {
		listPush(lines, `${pad}/** ${content[0]} */`);
		return;
	}
	listPush(lines, `${pad}/**`);
	for (let lineIndex = 0; lineIndex < content.length; lineIndex++) {
		listPush(lines, content[lineIndex] ? `${pad} * ${content[lineIndex]}` : `${pad} *`);
	}
	listPush(lines, `${pad} */`);
}

/**
 * Generate TypeScript declaration file content
 * @param {Array<{key: string, type: string, comment: (string|null), docs?: (string[]|null)}>} members - Root members.
 * @param {object} options - Generation options
 * @param {string|null} [rootCall=null] - The api root function's type, when the root is a function (#803).
 * @param {string[]|null} [rootDocs=null] - The root function's JSDoc lines, when documentation is on.
 * @returns {string} Declaration file content
 * @private
 */
function generateDeclaration(members, options, rootCall = null, rootDocs = null) {
	const interfaceName = options.interfaceName;
	const augment = options.augmentRuntime !== false;
	const lines = [];

	listPush(lines, "/**");
	listPush(lines, ` * Generated TypeScript declarations for Slothlet API`);
	listPush(lines, ` * @generated ${DateMethods.toISOString(new Date())}`);
	listPush(lines, " */");
	listPush(lines, "");

	if (augment) {
		listPush(lines, `import type { SlothletAPI } from "@cldmv/slothlet";`);
		listPush(lines, "");
	}

	listPush(lines, `export interface ${interfaceName} {`);
	// A function root makes the api, and `self`, callable as that function (#803). Its arguments and result are taken
	// from the function's own type; the call signature is inherited by `SlothletSelf` below.
	if (rootCall) {
		const fn = `Extract<${rootCall}, (...args: any[]) => any>`;
		const note = "The api root's own function (`api()`, and `self()` in a leaf).";
		if (rootDocs) renderDocBlock(rootDocs, note, "\t", lines);
		else listPush(lines, `\t/** ${note} */`);
		listPush(lines, `\t(...args: Parameters<${fn}>): ReturnType<${fn}>;`);
	}
	renderMembers(members, 1, lines);
	listPush(lines, "}");
	listPush(lines, "");

	// Type `self` for every leaf that imports it (#484). `self` is declared as the empty
	// `SlothletSelf` class in `@cldmv/slothlet/runtime`; an interface of the same name merges into
	// that class, so extending it here gives `self.*` the api's full shape in .ts, .mts and
	// JSDoc-checked .mjs/.cjs leaves alike. (A `declare const self` in this file would be scoped to
	// this module — the file has top-level exports — and could not retype an imported binding.)
	// `self` is the same bound api `slothlet()` returns, so it also carries the framework surface
	// (`self.slothlet.*`, `self.shutdown()`), which `SlothletAPI` describes. The two heritage clauses
	// merge into one `SlothletSelf` that extends both.
	if (augment) {
		listPush(lines, `declare module "@cldmv/slothlet/runtime" {`);
		listPush(lines, `\tinterface SlothletSelf extends ${interfaceName} {}`);
		listPush(lines, `\tinterface SlothletSelf extends SlothletAPI {}`);
		listPush(lines, "}");
		listPush(lines, "");
	}

	return ArrayMethods.join(lines, "\n");
}
