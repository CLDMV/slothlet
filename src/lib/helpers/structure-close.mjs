/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/structure-close.mjs
 *	@Date: 2026-12-11T21:07:37-08:00 (1797052057)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T01:21:53-08:00 (1797672113)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Refusals of changes to api structure: a closing of the api root or one of its nodes is refused unless the
 * instance may close it (the creation option `api.mutations.freeze`); a function a module exports is api structure with
 * them, so it closes only with the option, while the plain data the api holds (an object, an array, a class instance, a
 * `Map`) closes either way.
 * @module @cldmv/slothlet/helpers/structure-close
 * @internal
 */
import { SlothletError } from "#errors";
import { t } from "#i18n";
import { fileParts, util } from "#helpers/platform";
import { sanitizePropertyName } from "#helpers/sanitize";
import { isCompositionLayer, layerHeldKeys } from "#helpers/composition";
import {
	ArrayMethods,
	Arrays,
	Objects,
	Reflect,
	String,
	StringMethods,
	WeakSet,
	WeakSetMethods,
	mapList,
	splitText
} from "#helpers/intrinsics";

/**
 * The instances that may close api structure (the creation option `api.mutations.freeze`). One writer, {@link allowStructureClose},
 * and one reader, {@link refuseStructureClose}: the decision is not read from `slothlet.config` when a closing happens, because
 * that object is replaced on every reload, and nothing a module can reach holds it.
 * @type {WeakSet<object>}
 * @private
 */
const MAY_CLOSE = new WeakSet();

/**
 * Record that an instance may close api structure. Called once, when the instance is created with the option on.
 * @param {object} slothlet - The instance.
 * @returns {void}
 * @package
 */
export function allowStructureClose(slothlet) {
	WeakSetMethods.add(MAY_CLOSE, slothlet);
}

/**
 * Whether an instance refuses closing its structure.
 * @param {object} slothlet - The instance.
 * @returns {boolean} False only for an instance created with the option on.
 * @package
 */
export function refusesStructureClose(slothlet) {
	return !WeakSetMethods.has(MAY_CLOSE, slothlet);
}

/**
 * Throw API_STRUCTURE_CLOSE_REFUSED for the instance's structure, unless the instance may close it (the creation option):
 * then it returns, and the caller goes on with the code the closing met before the refusal existed.
 * @param {object} slothlet - The instance the node belongs to.
 * @param {string} where - What was being closed, as the i18n key that names it (`STRUCTURE_CLOSE_WHERE_*`).
 * @param {string|string[]} path - Its api path.
 * @returns {void}
 * @throws {SlothletError} API_STRUCTURE_CLOSE_REFUSED
 */
export function refuseStructureClose(slothlet, where, path) {
	if (WeakSetMethods.has(MAY_CLOSE, slothlet)) return;
	refuseNamespaceClose(where, path);
}

/**
 * Throw API_STRUCTURE_CLOSE_REFUSED for a closing of api structure, naming the path the closing was at: the thrower behind
 * {@link refuseStructureClose}, and the one every refusal of this kind goes through. (The name is from the framework
 * namespace refusal this helper once carried.)
 * @param {string} where - What was being closed, as the i18n key that names it (`STRUCTURE_CLOSE_WHERE_*`); the key is
 *   translated for the message, so every language names the kind in its own words.
 * @param {string|string[]} path - Its api path.
 * @returns {never}
 * @throws {SlothletError} API_STRUCTURE_CLOSE_REFUSED
 */
export function refuseNamespaceClose(where, path) {
	const shown = Arrays.isArray(path) ? ArrayMethods.join(path, ".") : String(path ?? "");
	throw new SlothletError("API_STRUCTURE_CLOSE_REFUSED", { where: t(where), path: shown === "" ? "(root)" : shown });
}

/**
 * Whether a definition fixes the member it makes: `configurable: false`, or a new member whose descriptor leaves
 * `configurable` out (the language then makes it non-configurable).
 * @param {object} holder - What holds the member now (to tell a new member from an existing one).
 * @param {string|symbol} prop - The member.
 * @param {object} descriptor - The descriptor as the trap receives it.
 * @returns {boolean}
 */
export function isFixedDefinition(holder, prop, descriptor) {
	if (descriptor.configurable === false) return true;
	if ("configurable" in descriptor) return false;
	return Reflect.getOwnPropertyDescriptor(holder, prop) === undefined;
}

/**
 * Whether a function node holds a member that is not one of the function's own: a node composed from another file or
 * folder. A member of the function's own value — a static member, or a member of one — comes from the function's own
 * file and extends the function's own export path: a default export's members sit under `default`, a named export's
 * under its own name. A node from another file is composed, whatever its path names.
 * @param {object} wrapper - The node's wrapper.
 * @param {Function} [resolveWrapper] - Turns a node into its wrapper.
 * @returns {boolean}
 */
function holdsOtherValues(wrapper, resolveWrapper) {
	if (typeof resolveWrapper !== "function") return false;
	const own = wrapper.____slothletInternal?.exportPath;
	const ownFile = wrapper.____slothletInternal?.filePath;
	let keys;
	try {
		keys = Reflect.ownKeys(wrapper);
	} catch {
		return false;
	}
	for (let index = 0; index < keys.length; index++) {
		if (typeof keys[index] !== "string") continue;
		let descriptor;
		try {
			descriptor = Reflect.getOwnPropertyDescriptor(wrapper, keys[index]);
		} catch {
			continue;
		}
		if (descriptor === undefined || !("value" in descriptor)) continue;
		const child = resolveWrapper(descriptor.value);
		if (child === null || child === undefined) continue;
		const internal = child.____slothletInternal;
		const path = internal?.exportPath;
		// A member of the function's own value comes from the function's own file: its export path extends the
		// function's own, and its file is the function's. A node from another file is composed, whatever its path.
		const isOwn =
			Arrays.isArray(path) &&
			internal?.filePath === ownFile &&
			(Arrays.isArray(own)
				? path.length > own.length && ArrayMethods.every(own, (segment, position) => path[position] === segment)
				: path[0] === "default" && path.length > 1);
		if (!isOwn) return true;
	}
	return false;
}

/**
 * The api path the file itself stands at: its path under the folder it was scanned from, folder by folder, with the
 * extension dropped and every name turned into the property name the api gives it (the instance's own sanitizer, so a
 * configured naming rule reads the same on both sides). The folder comes as an absolute path the file sits under, or as
 * the relative path a lazy materialization names it by. Null when the file cannot be placed under the folder, so the
 * node's own file cannot be named.
 * @param {string} file - The file's filesystem path (or URL).
 * @param {string|null} sourceFolder - The folder the file was scanned from.
 * @param {string} apiPath - The node's api path, which carries the file's relative path as its tail when the scan served
 *   a mount or an added folder, and names the folder before the file when the folder is the file's own.
 * @param {object|null} sanitize - The instance's sanitize helper, whose naming the api's names follow.
 * @returns {string|null} The file's own api path, or null when it cannot be named.
 * @internal
 */
function ownFilePath(file, sourceFolder, apiPath, sanitize) {
	if (typeof sourceFolder !== "string" || sourceFolder === "") return null;
	const slashes = StringMethods.replace(file, /\\/g, "/");
	const folder = StringMethods.replace(sourceFolder, /\\/g, "/");
	const path = String(apiPath ?? "");
	const { name } = fileParts(file);
	let relative = null;
	let ownFolder = "";
	if (StringMethods.startsWith(slashes, folder) && StringMethods.charAt(slashes, folder.length) === "/") {
		relative = StringMethods.slice(slashes, folder.length + 1);
	} else {
		// A folder the scan named by the file's own folder (a lazy materialization's `lib`): the file's own path is the
		// folder's name and the file's name under it. A deeper folder answers short, so the node's own file is not named
		// and the node stays data, as it was.
		ownFolder = fileParts(folder).name;
		if (ownFolder !== "" && ownFolder !== "." && StringMethods.endsWith(slashes, `/${ownFolder}/${name}`))
			relative = `${ownFolder}/${name}`;
	}
	if (relative === null) return null;
	const parts = splitText(relative, "/");
	if (parts.length === 0) return null;
	const last = parts.length - 1;
	const { ext } = fileParts(file);
	parts[last] = ext === "" ? parts[last] : StringMethods.slice(parts[last], 0, parts[last].length - ext.length);
	const nameOf = (part) => (sanitize ? sanitize.sanitizePropertyName(part) : sanitizePropertyName(part));
	if (parts.length > 1) {
		// A self-named file that is its folder's only entry composes as the folder: the load flattens the file's default
		// onto the folder's own path, so a folder holding one self-named default function answers at the folder's name.
		// The path then names the folder, not the file, and the node is the file's own value all the same. A file in a
		// folder with other entries keeps its own path below the folder's (its default sits under `default`), so the
		// folder's name alone never matches it.
		if (parts[last] === parts[last - 1]) {
			const folderName = nameOf(parts[last - 1]);
			if (path === folderName || StringMethods.endsWith(path, `.${folderName}`)) return path;
		}
		// The relative carries folder segments: the file's own api path is the node's own path when the path carries it
		// as its tail — the scan served the instance's base (the relative is the api path), or a mount or an added
		// folder, whose api path is the mount's. Every segment is named as the api names it — the same sanitization the
		// scan applies to the names it lays the api path out with — so a folder or file whose name on disk is not the
		// identifier the api gives it matches the path the same way an identifier-clean name does.
		const dotted = ArrayMethods.join(mapList(parts, nameOf), ".");
		return path === dotted || StringMethods.endsWith(path, `.${dotted}`) ? path : null;
	}
	// The relative is the file's name alone. Either the file sits directly in the folder the scan served and the path
	// names it, or the folder the scan named is the file's own folder (a lazy materialization's): the path then names
	// the folder before the file, and the file's own path is the whole path when that segment is the folder's own name
	// and the file does not sit named after its folder (a file named after its folder keeps the answer it had, its own
	// node's name read as a member's).
	const pathParts = splitText(path, ".");
	if (pathParts.length === 1) return pathParts[0] === nameOf(parts[0]) ? path : null;
	if (ownFolder === "") {
		const folderName = fileParts(folder).name;
		if (pathParts[pathParts.length - 2] === nameOf(folderName) && parts[0] !== folderName) return path;
	}
	return null;
}

/**
 * Whether a node is api structure (a composed namespace, a node not loaded yet, or a function a module exports) rather
 * than data.
 * A function or class that is the node's only value is structure: the function a module exports is an api leaf, not
 * plain data, so it closes only with the option. A member a file's exports hold (a named export, or a member of a
 * default export), and a function the api was handed (assigned to it, or held inside a value), is data of that value.
 * @param {object} wrapper - The node's wrapper.
 * @param {Function} moduleObjectOf - nodes.mjs moduleObjectOf.
 * @param {Function} [isDataMemberNode] - values.mjs isDataMemberNode.
 * @param {Function} [resolveWrapper] - Turns a node reached through the wrapper into its wrapper (null when it is none).
 * @returns {boolean}
 */
export function isStructureWrapper(wrapper, moduleObjectOf, isDataMemberNode, resolveWrapper) {
	const internal = wrapper.____slothletInternal;
	const impl = internal.impl;
	if (internal.mode === "lazy" && !internal.state?.materialized) return true;
	if (typeof impl === "function") {
		// The node is the file's own value — its api path names the file itself (a self-named file, or a default export
		// standing at its file's own path), or the file is the folder's only entry and composes as the folder (the
		// composition the load's single-file branch builds, whose export is the folder's value). The function a module
		// exports is an api leaf, not plain data: structure, as a folder is. A function the file's exports hold as one
		// member among others stands below the file's own path — data of that member, as it always was.
		const file = internal.filePath;
		const exportPath = internal.exportPath;
		const head = Arrays.isArray(exportPath) ? exportPath[0] : null;
		if (typeof file === "string") {
			const path = String(internal.apiPath ?? "");
			const own = ownFilePath(file, internal.sourceFolder, path, wrapper.____slothlet?.helpers?.sanitize ?? null);
			// The node's api path names the file itself — a member of the file's exports stands one or more segments
			// below it, so its api path is never the file's own.
			if (own !== null && path !== "" && path === own) {
				const segment = StringMethods.slice(path, StringMethods.lastIndexOf(path, ".") + 1);
				if (head === "default" || head === segment) return true;
				// A lazy materialization records the folder the node stands for, not the file it composed, and no export
				// path: the composition flattens the file's own value onto the folder's path (#1282), so an impl holding
				// none of the folder's other files is that file's value, as eager's `default` export path says for the
				// same folder. A composed one — members carried beside it — is judged by what it holds, below.
				if (internal.mode === "lazy" && head === null && layerHeldKeys(impl).length === 0) return true;
			}
			if (isCompositionLayer(impl) && layerHeldKeys(impl).length === 0 && head === "default") return true;
		}
		// A folder that can also be called (a function default with named exports, other files or folders composed onto
		// it) is composed of more than one value: structure. Everything else a function node stands for is data of that
		// value.
		return (isCompositionLayer(impl) && layerHeldKeys(impl).length > 0) || holdsOtherValues(wrapper, resolveWrapper);
	}
	if (impl === null || impl === undefined) return true;
	if (typeof impl !== "object") return false;
	// A value assigned to the api (`api.o = { … }`) is not built from a file: it is data.
	if (internal.filePath === null || internal.filePath === undefined) return false;
	if (typeof isDataMemberNode === "function" && isDataMemberNode(wrapper)) return false;
	if (moduleObjectOf(wrapper) !== null) return false;
	if (Arrays.isArray(impl) || util.types.isProxy(impl)) return false;
	const proto = Objects.getPrototypeOf(impl);
	if (proto !== Objects.getPrototypeOf({}) && proto !== null) return false;
	return true;
}
