/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/structure-close.mjs
 *	@Date: 2026-12-11T21:07:37-08:00 (1797052057)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T00:56:30-08:00 (1798275390)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The gate for closings of api structure: an instance created with the experimental option
 * `api.mutations.freeze` may close its own api structure (freeze, seal or prevent extensions on the root or a node, or
 * define a non-configurable member on one), and every other instance refuses such a closing with
 * `API_STRUCTURE_CLOSE_REFUSED`. The gate is one writer, {@link allowStructureClose}, and one reader,
 * {@link refuseStructureClose}; what a closing touches — api structure or the plain data the api holds — is decided by
 * the caller, from the kind the api's own records hold for the node.
 * @module @cldmv/slothlet/helpers/structure-close
 * @internal
 */
import { SlothletError } from "#errors";
import { t } from "#i18n";
import { isCompositionLayer, layerHeldKeys, layerUnderlying } from "#helpers/composition";
import { isFrameworkReservedKey } from "#helpers/reserved-keys";
import {
	Arrays,
	ArrayMethods,
	Objects,
	String,
	StringMethods,
	SetMethods,
	setFrom,
	WeakSet,
	WeakSetMethods,
	Reflect,
	concatLists
} from "#helpers/intrinsics";
import { util } from "#helpers/platform";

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
 * {@link refuseStructureClose}, and the one every refusal of this kind goes through.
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
 * Whether a definition fixes a member of an open holder: `configurable: false`, or a new member whose descriptor leaves
 * `configurable` out (the language then makes it non-configurable). A member a holder that is not extensible already has is
 * not one: that closing was judged when the holder was closed, so the redefinitions that follow it (the rest of a freeze)
 * do not judge the node again, once a member.
 * @param {object} holder - What holds the member now (to tell a new member from an existing one).
 * @param {string|symbol} prop - The member.
 * @param {object} descriptor - The descriptor as the trap receives it.
 * @returns {boolean}
 */
export function isFixedDefinition(holder, prop, descriptor) {
	// A member a closed holder already has was judged with the closing: `Object.freeze` redefines each one after it.
	if (!Reflect.isExtensible(holder) && Reflect.getOwnPropertyDescriptor(holder, prop) !== undefined) return false;
	if (descriptor.configurable === false) return true;
	if ("configurable" in descriptor) return false;
	return Reflect.getOwnPropertyDescriptor(holder, prop) === undefined;
}

/**
 * The kind of the value a writer places at a path, worked out once, when the writer's entry is pushed on the path's
 * ownership stack (see `OwnershipManager#register`). Nothing else works a kind out: the entry holds it, and every closing
 * is judged by the entries' kinds (see {@link closeKindIsStructure}).
 *
 * "Structure" is what slothlet must keep open to build the api: a folder, every function or class a module exports as
 * its own leaf, and a node members were composed onto from more than one file, unless what was composed over is an
 * array. "Data" is what the api merely holds: an object a module exports as its own value, an array, a `Map`, a class
 * instance, and any member below an export's own path. A value the api was handed (assigned to it, or held inside
 * another value) is data of that value. A node that has not loaded yet has no kind: `null`, until its own load sets it.
 * @param {object} internal - The node's `____slothletInternal`.
 * @param {object} [wrapper] - The node's wrapper, to read the members composed onto it.
 * @returns {"structure"|"data"|null} The value's kind; `null` for a lazy node that has not loaded.
 * @package
 *
 * @example
 * closeKindOfInternal(unloadedWrapper.____slothletInternal); // null: it has not loaded
 * closeKindOfInternal(loadedObjectNode.____slothletInternal); // "data": an object default closes as data does
 */
export function closeKindOfInternal(internal, wrapper) {
	// No record to read: the value answers as a stand-in does, which counts as structure.
	if (internal === null || internal === undefined) return "structure";
	// A value the api was handed is data, and so is everything in it, whatever folder it was written below.
	if (holdsHanded(internal)) return "data";
	// A node slothlet made to hold a mount (a parent made on the way to one, the node an inline add mounts) is structure.
	if (internal.holdsMounts === true) return "structure";
	// A member of a value that is data is data of that value, at any depth, unless it is exported under a name of its
	// own, which the export rules below judge. A real file records no export path for a member below a data value, and
	// a path deeper than the export's own name for a member below an export's own path; an inline add's synthetic build
	// records a path for everything it holds, so the depth — not the path's mere presence — is what tells the two apart.
	if (internal.belowData === true && (!internal.exportPath || internal.exportPath.length > 1)) return "data";
	// What an inline add holds has no file to read an export path from: a function or class that is itself an export is
	// structure, as a module's own leaf is, and anything else, a plain object in it with everything below, is data. A
	// node the add has made and put nothing on yet has no kind until it does.
	if (typeof internal.filePath === "string" && StringMethods.startsWith(internal.filePath, "synthetic:")) {
		const held = internal.impl;
		if (typeof held === "function" || (internal.mode === "lazy" && !internal.state?.materialized)) return "structure";
		return held === null || held === undefined ? null : "data";
	}
	// A node that has not loaded has no kind until its own load sets it.
	if (internal.mode === "lazy" && !internal.state?.materialized) return null;
	// A folder is structure, whatever loads into it: the build lists the folder's entries on the node itself
	// (the entry names, the scanned subfolders, a file the folder composes as its own module or beside its entries).
	// `!= null` — a record that leaves a signal out (a stand-in for a wrapper in a test, an internal built before
	// the field existed) carries no folder evidence, it does not carry the field as null does.
	if (internal.memberNames != null || internal.entryFolders != null || internal.selfFile === true || internal.soleEntry != null)
		return "structure";
	const exportPath = internal.exportPath;
	// A member below an export's own path (a member of a default export's object, a static of a named function) is
	// data of that export's value, as it always was.
	if (Arrays.isArray(exportPath) && exportPath.length > 1) return "data";
	const impl = internal.impl;
	// A node whose load found nothing yet (a value the load has not reached) is structure, as an unloaded one is.
	if (impl === null || impl === undefined) return "structure";
	// A function or class a module exported as its own leaf — a lone default export, a named export of the function
	// itself, or the file a lazy load composed as its folder's own value — is an api leaf, not plain data: it closes
	// only with the option, as a folder does. A function the api was handed (assigned to it, not read off a file's
	// exports) is data of that value.
	if (typeof impl === "function") {
		// A function members were composed onto from more than one file is structure, whatever its export path names
		// (a callable folder) — except a module's exported array, which is data, so closing it closes the array as
		// plain JavaScript closes it (#603). An empty layer holds what the function's own path rules decide.
		if (isCompositionLayer(impl)) {
			if (Arrays.isArray(layerUnderlying(impl))) return "data";
			if (layerHeldKeys(impl).length > 0) return "structure";
		}
		if (Arrays.isArray(exportPath) && exportPath.length === 1) return "structure";
		return internal.mode === "lazy" && typeof internal.filePath === "string" ? "structure" : "data";
	}
	if (typeof impl !== "object") return "data";
	// A value assigned to the api (`api.o = { … }`) is not built from a file: it is data.
	if (internal.filePath === null || internal.filePath === undefined) return "data";
	// A named export a file holds an object as is data of that value — a member among the file's exports, closing as
	// the object does. The file's own default export is not: it is the file's own value, as a lone default function
	// is, and is judged by what the node holds below.
	if (Arrays.isArray(exportPath) && exportPath.length > (exportPath[0] === "default" ? 1 : 0)) return "data";
	// A node members were composed onto from more than one file is structure, whatever the value is — except a
	// module's exported array, which is data, so closing it closes the array as plain JavaScript closes it (#603).
	if (isCompositionLayer(impl)) {
		if (Arrays.isArray(layerUnderlying(impl))) return "data";
		if (layerHeldKeys(impl).length > 0) return "structure";
	}
	// The module's own object the node was built beside (#746): the node answers for a copy of it, and a member the
	// copy holds that the object does not was composed onto it from another file — that composes the node, and it is
	// structure. A copy that adds nothing, or the object itself, is data of that object.
	const object = internal.moduleObject;
	if (object !== null && object !== undefined && typeof object === "object" && object !== impl) {
		// The members the node holds are the ones compared — those its impl carries and those the wrapper holds
		// beside it: a member either holds that the module's own object does not was composed onto the node from
		// another file or from the file's own named exports (#746).
		let keys;
		try {
			keys = concatLists(Reflect.ownKeys(impl), wrapper === null || wrapper === undefined ? [] : Reflect.ownKeys(wrapper));
		} catch {
			return "data";
		}
		const objectKeys = setFrom(Reflect.ownKeys(object));
		const composed = ArrayMethods.some(
			keys,
			(key) => typeof key === "string" && !isFrameworkReservedKey(key) && !SetMethods.has(objectKeys, key)
		);
		return composed ? "structure" : "data";
	}
	if (object !== null && object !== undefined) return "data";
	// An array a module exports is data (r8), as a proxy-backed value is: closing either closes the value.
	if (Arrays.isArray(impl) || util.types.isProxy(impl)) return "data";
	// A namespace the build composed (a folder's entries, a file's own namespace with its exports, a plain object a
	// file holds as its own value) is structure. An instance of a class, a `Map` and every other value with a
	// prototype of its own is data of that value.
	const proto = Objects.getPrototypeOf(impl);
	return proto !== Objects.prototype && proto !== null ? "data" : "structure";
}

/**
 * Whether what is made below a node is a member of data: the node is data, or it holds an export of an inline add,
 * which has no file of its own to read an export path from.
 * @param {object} internal - The holding node's `____slothletInternal`.
 * @param {object} wrapper - The holding node's wrapper.
 * @returns {boolean} Whether it is.
 * @package
 *
 * @example
 * holdsData(arrayNode.____slothletInternal, arrayNode); // true: its elements are data
 */
export function holdsData(internal, wrapper) {
	if (typeof internal.filePath === "string" && StringMethods.startsWith(internal.filePath, "synthetic:"))
		return internal.holdsMounts !== true;
	return closeKindOfInternal(internal, wrapper) === "data";
}

/**
 * The kind a value registered at a path has, for a registration that carries the value itself rather than a node:
 * a node is judged by its own record, and a raw value by what it is — a function or class a module exported as its
 * own leaf is structure, everything else the api was handed is data.
 * @param {*} value - The registered value: a node's proxy when one stands for it, otherwise the raw value.
 * @param {string[]|null} exportPath - Where the value sits in its file's module namespace, when the registration
 *   knows it; null when the value was not read off a file's exports.
 * @returns {"structure"|"data"} The value's kind.
 * @package
 */
export function closeKindOfValue(value, exportPath) {
	if (value === null || value === undefined) return "structure";
	// A member below an export's own path is data of that export's value, whatever it is.
	if (Arrays.isArray(exportPath) && exportPath.length > 1) return "data";
	// A layer the composition made is judged by what it layers over, before what the value answers as: a layer over
	// a function is a callable the exports were composed onto, and is structure as a callable folder is — except a
	// module's exported array under it, which is data (#603).
	if (isCompositionLayer(value)) return Arrays.isArray(layerUnderlying(value)) ? "data" : "structure";
	// A function or class a module exported as its own leaf — a lone default export, or a named export of the
	// function itself — is structure. A function held inside a value (a member of an export's object) is data of
	// that value: its registration names no export of its own.
	if (typeof value === "function") return Arrays.isArray(exportPath) && exportPath.length === 1 ? "structure" : "data";
	return "data";
}

/**
 * Whether a node still holds a value the api was handed: it was stored on it (assigned, defined, or put back by a reload)
 * and nothing has put another value on the node since. Putting module content back goes through the node's own
 * `___setImpl`, which changes its impl, so the node holds the handed value no more and answers by its entries again. A
 * node that was deleted and is still referenced keeps what it held.
 * @param {object} internal - The node's `____slothletInternal`.
 * @returns {boolean} Whether it does.
 * @package
 */
export function holdsHanded(internal) {
	return internal.handed !== null && internal.handed !== undefined && (internal.invalid === true || internal.impl === internal.handedImpl);
}

/**
 * The node a value is, or a view of one stands for: set once by `unified-wrapper.mjs` as it loads, which is where a node
 * is told from any other value.
 * @type {Function|null}
 * @private
 */
let nodeOfValue = null;

/**
 * Hand this module the way a value's node is found (see {@link frontedNodeOf}). The first call is the one that counts.
 * @param {function(*): (object|null)} resolve - The node's wrapper for a node or a view of one, otherwise null.
 * @returns {void}
 * @package
 */
export function bindNodeResolver(resolve) {
	nodeOfValue ??= resolve;
}

/**
 * The node an impl stands for, when what a node holds is itself a node (an alias): the node, a view of it, or a layer
 * over either that holds no members of its own, as a lazy node's copy of a stored node is.
 * @param {*} impl - The impl a node holds.
 * @returns {object|null} The other node's wrapper, or null when the impl is a value of its own.
 * @package
 *
 * @example
 * frontedNodeOf(aliasInternal.impl) === mathWrapper; // api.ns = api.math
 */
export function frontedNodeOf(impl) {
	if (impl === null || (typeof impl !== "object" && typeof impl !== "function")) return null;
	const behind = isCompositionLayer(impl) && layerHeldKeys(impl).length === 0 ? layerUnderlying(impl) : impl;
	const node = nodeOfValue === null ? null : nodeOfValue(behind);
	return node?.____slothletInternal === undefined ? null : node;
}

/**
 * The nodes a node stands for: itself, then for an alias the node it was stored from, and so on to the node that holds a
 * value of its own.
 * @param {object} wrapper - The node's wrapper.
 * @returns {object[]} The wrappers, the node given first.
 * @package
 *
 * @example
 * aliasChain(a2Wrapper); // [a2, al, math]: api.al = api.math; api.a2 = api.al
 */
export function aliasChain(wrapper) {
	const chain = [wrapper];
	for (let hops = 0; hops < 64; hops++) {
		const node = chain[chain.length - 1];
		const fronted = frontedNodeOf(node.____slothletInternal?.impl);
		if (fronted === null || fronted === node) break;
		chain[chain.length] = fronted;
	}
	return chain;
}

/**
 * The node a node stands for: itself unless it is an alias (see {@link aliasChain}).
 * @param {object} wrapper - The node's wrapper.
 * @returns {object} The last wrapper of its chain.
 * @package
 *
 * @example
 * nodeStoodFor(a2Wrapper) === mathWrapper; // api.al = api.math; api.a2 = api.al
 */
export function nodeStoodFor(wrapper) {
	const chain = aliasChain(wrapper);
	return chain[chain.length - 1];
}

/**
 * Put an impl on a node together with what says whether the api was handed it: the record and the impl it is held as are
 * written as a pair, never one alone (#1464). A value put with no record (module content) ends the node's hold of a
 * handed value. A node stored on another is no value of its own: it gets no record, and is judged as the node it is
 * (see {@link frontedNodeOf}), with what is below it.
 * @param {object} internal - The node's internal state.
 * @param {*} impl - The impl the node now holds.
 * @param {{after: number}|null} [handed=null] - The record of a value the api is handed, or null.
 * @returns {void}
 * @package
 *
 * @example
 * holdImpl(internal, clone, handedNow(slothlet)); // the node holds a value the api was handed
 * holdImpl(internal, moduleContent); // the node holds what a module exports
 */
export function holdImpl(internal, impl, handed = null) {
	const record = handed !== null && frontedNodeOf(impl) === null ? handed : null;
	internal.impl = impl;
	internal.handed = record;
	internal.handedImpl = record === null ? null : impl;
}

/**
 * The record of a value the api is handed now: `after` is the last placement number given, so an entry with a higher one
 * was mounted after the value was written (#1464).
 * @param {object} slothlet - The instance.
 * @returns {{after: number}} The record, shared by the node that holds the value and every node made below it.
 * @package
 */
export function handedNow(slothlet) {
	return { after: slothlet?.handlers?.ownership?.lastRank?.() ?? -1 };
}

/**
 * Whether an inline add's mount holds its exports as a folder holds its files (#1464): every inline add but one of a lone
 * default, which is judged as a file's lone default is.
 * @param {object} exports - The add's export map.
 * @returns {boolean} Whether it does.
 * @package
 *
 * @example
 * inlineAddHoldsExports({ f() {}, b: {} }); // true
 * inlineAddHoldsExports({ default: {} }); // false
 */
export function inlineAddHoldsExports(exports) {
	const keys = Objects.keys(exports);
	return keys.length > 1 || (keys.length === 1 && keys[0] !== "default");
}

/**
 * Whether closing the node is closing api structure (#1464): the node a closing is made on is judged, or for an alias the
 * node it stands for, never the path it was reached on (see `OwnershipManager#nodeIsStructure`). An instance that may
 * close its structure is never asked.
 * @param {object} slothlet - The instance the node belongs to.
 * @param {object} wrapper - The node's wrapper.
 * @param {((function(object): (object|null))|null)} [readAs=null] - For a reader that holds nodes as they were (a run): the
 *   saved content of a node, or null to read the node as it is.
 * @returns {boolean} Whether the node is api structure.
 * @package
 */
export function closeKindIsStructure(slothlet, wrapper, readAs = null) {
	if (!refusesStructureClose(slothlet)) return false;
	const ownership = slothlet?.handlers?.ownership;
	/* v8 ignore next -- handlers.ownership is set up with every instance; the guard only keeps a tree without one fail-closed. */
	if (ownership === undefined || ownership === null) return true;
	return ownership.nodeIsStructure(wrapper, readAs);
}
