/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/handlers/unified-wrapper/root.mjs
 *	@Date: 2026-11-25T00:00:00-08:00 (1795593600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:22-08:00 (1798825342)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Root layer of the wrapper: the api root's services (gate, calls, listing, reads and changes of its members).
 *
 * Upward services: none; this layer reads only layers below it and the table's own entries.
 * @module @cldmv/slothlet/handlers/unified-wrapper/root
 * @internal
 */

import { refuseStructureClose, isFixedDefinition, handedNow, holdsHanded } from "#helpers/structure-close";
import { util } from "#helpers/platform";
import { treeBorrow } from "#helpers/tree-borrow";
import { internals as builtinsJoinInternals } from "#helpers/builtins-join";
import { internals as brandRecordInternals } from "#handlers/unified-wrapper/brand-record";
import { isCompositionLayer, layerForwards, layerMethodOriginal, layerUnderlying } from "#helpers/composition";
import { isFrameworkMemberName, isFrameworkReservedKey } from "#helpers/reserved-keys";
import {
	ArrayMethods,
	copyList as listCopy,
	listPush,
	Map,
	MapMethods,
	mapEntriesToArray,
	Objects,
	PrototypeFunctions,
	Reflect,
	Set,
	SetMethods,
	setToArray,
	setValues,
	String,
	WeakMap,
	WeakSet,
	WeakMapMethods,
	WeakSetMethods,
	FunctionMethods,
	Functions
} from "#helpers/intrinsics";

import { ownBindingsRefusal } from "#helpers/instance-imports";
import { codeLabel, isLanguageNameDescriptor } from "#helpers/builtin-forms";
import { anyRunOpen, beforeChange, domainOf, shallowCopy } from "#helpers/run-snapshot";
import { absorbsFrameworkName } from "#handlers/framework-internals";
import { HOST_IN_RELOAD } from "#helpers/flow-stores";
import { segmentsOf } from "#helpers/segments";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

// This file's share of #helpers/builtins-join's internal bindings (taken once, as it loads).
const { engineOf } = builtinsJoinInternals("lib/handlers/unified-wrapper/root");

// This file's share of #handlers/unified-wrapper/brand-record's internal bindings (taken once, as it loads).
const { enrollFront, objectRoute } = brandRecordInternals("lib/handlers/unified-wrapper/root");

/**
 * Bindings of the other parts of the wrapper this file uses, taken from the wrapper's method table when the chain is
 * registered (see `WrapperBase.link`), before any wrapper exists.
 */
let trustedRootOwn,
	registerLeafFile,
	hasOwn,
	FRAMEWORK_WRITES,
	ROOT_PROXIES,
	isUnchangingDefinition,
	memberUnchanged,
	HOST_READER,
	SEALED_SHELL_READER,
	unwrapSelfView,
	unwrapStoredView,
	selfModuleReader,
	FRAMEWORK_VIEW_TARGETS,
	SELF_FRAMEWORK_ROOTS,
	selfRootView,
	rootViewWriter,
	takeRunWrite,
	pendingRunWriteRecord,
	pendingRunOpeningDescriptor,
	runWriteRefused,
	hostOnInstance,
	hostChange,
	hostFront,
	asHostInstanceChange,
	noteInstanceChange,
	enforceRead,
	isTerminalData,
	enforceCodeMember,
	isCodeMemberWithheld,
	GIVEN_VIEWS,
	PINNED_CODE_MEMBERS,
	pinnedCodeMember,
	givenAsIs,
	givenMember,
	givenViewOn,
	INTRINSICS,
	makerInstanceID,
	memberHoldsCode,
	searchDepth,
	searchBudget,
	prototypeForReader,
	isReadRedacted,
	isHeldPrimitive,
	isRootFunctionAnswer,
	isHostRead,
	assertRootChange,
	assertOwnedWriteAt,
	enforcePermission,
	enforceLoadClosedRead,
	refuseFixedObjectDefinition,
	refuseFixedAccessorDefinition,
	inspectLabel,
	inspectSafe,
	inspectStable,
	textAnswer,
	inspectForm,
	UnifiedWrapper,
	isClassInstance,
	behindLayers,
	resolveWrapper,
	behindGivenView,
	registerInspectHook,
	INSPECT_HOOKS,
	isWrapper,
	readGateDecision,
	readGatingOn,
	protocolSymbols;
/** The registered `UnifiedWrapper`: the only class this layer's constructor builds for. @type {Function|undefined} */
let realClass;

/**
 * The value a stand-in {@link pinnedCodeMember} made stands for, or the value itself when it is none.
 * @param {*} value - The value.
 * @returns {*} What is behind it.
 * @private
 */
function behindPinnedCode(value) {
	return WeakMapMethods.get(PINNED_CODE_MEMBERS, value) ?? value;
}

/**
 * Whether a member a function node or function root is about to hold fixed holds the module's code, and so is held as a
 * stand-in (see {@link pinnedCodeMember}): an object or function no api node stands for, holding code.
 * @param {*} value - The member's value.
 * @param {object|null} slothlet - The instance, whose `permissions.search` bounds the search.
 * @returns {boolean} True when it is.
 * @private
 */
function pinsAsCode(value, slothlet) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return false;
	if (WeakMapMethods.has(PINNED_CODE_MEMBERS, value) || resolveWrapper(value) !== null || WeakSetMethods.has(INTRINSICS, engineOf(value)))
		return false;
	return memberHoldsCode(value, searchDepth(slothlet) + 1, searchBudget(slothlet));
}

/**
 * The api root's given prototype, as whoever reads the root now is handed it (see {@link givenPrototypeFor}),
 * kept on the root's own record.
 * @param {object} slothlet - The instance.
 * @param {object} holder - The root's record of its views.
 * @param {object|Function|null} prototype - The prototype.
 * @param {boolean} [closed=false] - Whether the view is for the closed root's target, which every holder is handed.
 * @returns {object|Function|null} What the reader is handed.
 * @internal
 */
function rootPrototypeFor(slothlet, holder, prototype, closed = false) {
	if (givenAsIs(prototype)) return prototype;
	let reader = SEALED_SHELL_READER;
	if (!closed) {
		if (!slothlet.handlers?.permissionManager?.isEnabled()) return prototype;
		reader = selfModuleReader(slothlet);
		if (reader === null || reader === HOST_READER) return prototype;
	}
	return givenViewOn(holder, rootGate(slothlet), null, prototype, reader, () => assertRootChange(slothlet, null));
}

/**
 * A member the api root inherits from a prototype it was given, as module code reading the root is handed it: under
 * the rules a member of the root by that name is read under (see {@link givenMember}). The host, and everyone
 * while the permission system is off, reads it as the root reads any member.
 * @param {object} slothlet - The instance.
 * @param {object} holder - The root's record of its views.
 * @param {object|Function} prototype - The prototype the member was read from.
 * @param {string|symbol} prop - The member's key.
 * @param {*} value - What the prototype answered.
 * @returns {*} What the reader is handed.
 * @throws {SlothletError} PERMISSION_DENIED when the reader may not read the member.
 * @internal
 */
function rootInheritedRead(slothlet, holder, prototype, prop, value) {
	const viewed = rootPrototypeFor(slothlet, holder, prototype);
	const record = WeakMapMethods.get(GIVEN_VIEWS, viewed);
	if (record === undefined || record.value !== prototype || typeof value === "function") return rootMemberRead(slothlet, prop, value);
	return givenMember(record, prop, value);
}

/**
 * The api root as the read gate takes a node, per instance (see {@link rootGate}).
 * @type {WeakMap<object, object>}
 * @private
 */
const ROOT_GATES = new WeakMap();

/**
 * The api root as the read gate takes a node: its path is empty and what it holds is the instance's api. A member of
 * the root is then decided by the same gate, at its own name, as a member of any node is at the node's path and its name.
 * @param {object} slothlet - The instance.
 * @returns {object} The root's stand-in for the gate.
 * @private
 */
function rootGate(slothlet) {
	let gate = WeakMapMethods.get(ROOT_GATES, slothlet);
	if (gate === undefined) {
		gate = {
			____slothlet: slothlet,
			____SlothletError: slothlet.SlothletError,
			____slothletInternal: {
				apiPath: "",
				filePath: null,
				get impl() {
					return slothlet.api;
				}
			}
		};
		WeakMapMethods.set(ROOT_GATES, slothlet, gate);
	}
	return gate;
}

/**
 * Whether the read gate is on for an instance.
 * @param {object} slothlet - The instance.
 * @returns {boolean} True when reads are gated.
 * @private
 */
function readsGated(slothlet) {
	return readGatingOn(slothlet.handlers?.permissionManager);
}

/**
 * A call or construction of the api root's function, checked as a call of a function node is: through the root
 * itself, or through `call`, `apply`, `bind` or `Reflect.apply`, a reader the rules refuse a call of the root is refused.
 * The host's own calls are allowed, as at any node.
 * @param {object} slothlet - The instance.
 * @param {Array<*>} args - The call's arguments.
 * @returns {void}
 * @throws {SlothletError} PERMISSION_DENIED when the caller may not call the root.
 * @internal
 */
function rootCallCheck(slothlet, args) {
	enforcePermission(rootGate(slothlet), args);
}

/**
 * The api root file of each instance's base load, when its default export is a function (see
 * {@link noteRootFile}).
 * @type {WeakMap<object, {filePath: string, moduleID: string|null}>}
 * @private
 */
const ROOT_FILES = new WeakMap();

/**
 * The leaf the api root's function runs as, per instance (see {@link rootLeaf}).
 * @type {WeakMap<object, UnifiedWrapper>}
 * @private
 */
const ROOT_LEAVES = new WeakMap();

/**
 * The file whose default function is the api root of an instance's base load (see {@link noteRootFile}), or
 * null when its root is no function: what a generated declaration types the root's call by (#803).
 * @param {object} slothlet - The instance.
 * @returns {string|null} The root file's path.
 * @internal
 */
function rootFileOf(slothlet) {
	return WeakMapMethods.get(ROOT_FILES, slothlet)?.filePath ?? null;
}

/**
 * Record the file whose default function is the api root of an instance's base load, and the module it was loaded
 * for: the root's leaf is built from them.
 * @param {object} slothlet - The instance.
 * @param {string} filePath - The root file.
 * @param {string|null} moduleID - The base module.
 * @returns {void}
 * @internal
 */
function noteRootFile(slothlet, filePath, moduleID) {
	WeakMapMethods.set(ROOT_FILES, slothlet, { filePath, moduleID: moduleID ?? null });
	WeakMapMethods.delete(ROOT_LEAVES, slothlet);
}

/**
 * The leaf the api root's function runs as: a node of the base module at the root's path (`""`), built from the root
 * file, so a call of the root enters it as a call of a function node enters the node. The root's own code then runs
 * as the root (rules whose caller pattern matches `""`, `**` among them, and `policy`), whoever called it. It
 * has no Proxy of its own and is reached only as the identity of the root's calls. Null when the api root is no
 * function.
 * @param {object} slothlet - The instance.
 * @returns {UnifiedWrapper|null} The leaf.
 * @private
 */
function rootLeaf(slothlet) {
	const root = slothlet.api;
	if (typeof root !== "function") return null;
	const fn = layerUnderlying(root);
	const held = WeakMapMethods.get(ROOT_LEAVES, slothlet);
	if (held !== undefined && held.____slothletInternal.impl === fn) return held;
	const source = WeakMapMethods.get(ROOT_FILES, slothlet) ?? null;
	const leaf = new UnifiedWrapper(slothlet, {
		mode: "eager",
		apiPath: "",
		initialImpl: fn,
		isCallable: true,
		deferChildAdopt: true,
		exportPath: ["default"],
		moduleID: source?.moduleID ?? null
	});
	// The file is recorded after construction, so building the leaf announces no node of the tree; its code is indexed
	// as this leaf's, as a node's is.
	leaf.____slothletInternal.filePath = source?.filePath ?? null;
	WeakSetMethods.add(trustedRootOwn.genuineWrappers, leaf);
	if (source?.filePath) registerLeafFile(leaf);
	WeakMapMethods.set(ROOT_LEAVES, slothlet, leaf);
	return leaf;
}

/**
 * Run the api root's function, its call checked already (see {@link rootCallCheck}), as a call of the root's
 * leaf ({@link rootLeaf}): its own `self` reads are the root's, whoever called it. What it returns is handed out
 * as a function node's result is. A construction runs the same way.
 * @param {object} slothlet - The instance.
 * @param {*} thisArg - The call's receiver.
 * @param {Array<*>} args - The call's arguments.
 * @param {boolean} [construct=false] - Whether the root is constructed.
 * @returns {*} What the root returned.
 * @internal
 */
function rootCall(slothlet, thisArg, args, construct = false) {
	const root = slothlet.api;
	const contextManager = slothlet.contextManager;
	const leaf = contextManager?.runInContext && slothlet.instanceID ? rootLeaf(slothlet) : null;
	if (leaf === null) return construct ? Reflect.construct(root, args) : Reflect.apply(root, thisArg, args);
	const fn = leaf.____slothletInternal.impl;
	if (construct) {
		const instanceID = makerInstanceID(slothlet) ?? slothlet.instanceID;
		return contextManager.runInContext(
			instanceID,
			(...made) => Reflect.construct(fn, made),
			undefined,
			args,
			leaf,
			true,
			false,
			null,
			null,
			true
		);
	}
	return contextManager.runInContext(
		makerInstanceID(slothlet) ?? slothlet.instanceID,
		fn,
		thisArg,
		args,
		leaf,
		true,
		false,
		null,
		null,
		true
	);
}

/**
 * `Function.prototype.call`, `apply` and `bind` as they were when slothlet loaded, by name.
 * @type {Readonly<Record<string, Function>>}
 * @private
 */
const FUNCTION_INVOKERS = Objects.freeze({
	__proto__: null,
	call: PrototypeFunctions.Function.call,
	apply: PrototypeFunctions.Function.apply,
	bind: PrototypeFunctions.Function.bind
});

/**
 * The `call`, `apply` and `bind` the api root hands out for its function, per instance, by name.
 * @type {WeakMap<object, Map<string, Function>>}
 * @private
 */
const ROOT_INVOKERS = new WeakMap();

/**
 * The members code wrote onto an api root at runtime (`api.x = …`, `self.x = …`), by the api object they were written
 * into, so a full reload keeps them on the reloaded tree (#707). A write the framework makes (a build, the `reference`
 * object) is not one.
 * @type {WeakMap<object, Set<string|symbol>>}
 * @private
 */
const ROOT_WRITES = new WeakMap();

/**
 * The members code deleted from an api root at runtime (`delete api.x`), by the api object they were deleted from, so a
 * reload keeps them deleted (#1132). A removal the framework makes (a `remove()`, a rebuild) is not one, and a member
 * the api holds again is no deletion to keep.
 * @type {WeakMap<object, Set<string|symbol>>}
 * @private
 */
const ROOT_DELETES = new WeakMap();

/**
 * The members of {@link ROOT_WRITES} whose attributes code changed and whose value it never did, by api object: a reload
 * keeps their attributes and gives them the value it rebuilt.
 * @type {WeakMap<object, Set<string|symbol>>}
 * @private
 */
const ROOT_ATTRIBUTES = new WeakMap();

/**
 * Note a member written onto an api root at runtime, or one removed from it (see {@link ROOT_WRITES}).
 * @param {object} slothlet - The instance.
 * @param {object|Function} api - The api object written.
 * @param {string|symbol} prop - The member.
 * @param {boolean} written - Whether it was written (false: removed).
 * @param {boolean} [attributesOnly=false] - Whether the write left the value the member held.
 * @returns {void}
 * @private
 */
function noteRootWrite(slothlet, api, prop, written, attributesOnly = false) {
	// A change the host makes while a full reload builds the new copy is the host's, not the build's, though the build is running.
	const own = (slothlet.____buildDepth > 0 && slothlet[HOST_IN_RELOAD]?.() !== true) || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi);
	if (!written) {
		const keys = WeakMapMethods.get(ROOT_WRITES, api);
		if (keys !== undefined) SetMethods.delete(keys, prop);
		if (!own) noteRootKey(ROOT_DELETES, api, prop);
		return;
	}
	const deleted = WeakMapMethods.get(ROOT_DELETES, api);
	if (deleted !== undefined) SetMethods.delete(deleted, prop);
	if (own) return;
	// A value written stays written, whatever is changed about the member afterwards.
	if (!attributesOnly) forgetRootKey(ROOT_ATTRIBUTES, api, prop);
	else if (!hasRootKey(ROOT_WRITES, api, prop)) noteRootKey(ROOT_ATTRIBUTES, api, prop);
	noteRootKey(ROOT_WRITES, api, prop);
}

/**
 * Whether a member is in one of the records of an api root's runtime changes (see {@link noteRootKey}).
 * @param {WeakMap<object, Set<string|symbol>>} records - The record.
 * @param {object|Function} api - The api object.
 * @param {string|symbol} prop - The member.
 * @returns {boolean} Whether it is.
 * @private
 */
function hasRootKey(records, api, prop) {
	const keys = WeakMapMethods.get(records, api);
	return keys !== undefined && SetMethods.has(keys, prop);
}

/**
 * Take a member out of one of the records of an api root's runtime changes (see {@link noteRootKey}).
 * @param {WeakMap<object, Set<string|symbol>>} records - The record.
 * @param {object|Function} api - The api object.
 * @param {string|symbol} prop - The member.
 * @returns {void}
 * @private
 */
function forgetRootKey(records, api, prop) {
	const keys = WeakMapMethods.get(records, api);
	if (keys !== undefined) SetMethods.delete(keys, prop);
}

/**
 * Note a member in one of the records of an api root's runtime changes ({@link ROOT_WRITES}, {@link ROOT_DELETES}).
 * @param {WeakMap<object, Set<string|symbol>>} records - The record.
 * @param {object|Function} api - The api object.
 * @param {string|symbol} prop - The member.
 * @returns {void}
 * @private
 */
function noteRootKey(records, api, prop) {
	let keys = WeakMapMethods.get(records, api);
	if (keys === undefined) WeakMapMethods.set(records, api, (keys = new Set()));
	SetMethods.add(keys, prop);
}

/**
 * Note a member deleted from an api root the way code's own delete is noted (see {@link noteRootWrite}), for a
 * reload's replay to leave the tree as the delete it replays for left it (#1711): the record a reload keeps reads
 * the member as deleted whatever the build state the note is made in, so the take-off is made unconditionally.
 * @param {object|Function} api - The api object.
 * @param {string|symbol} prop - The member.
 * @returns {void}
 * @internal
 *
 * @example
 * noteRootRuntimeDelete(api, "second");
 */
function noteRootRuntimeDelete(api, prop) {
	const keys = WeakMapMethods.get(ROOT_WRITES, api);
	if (keys !== undefined) SetMethods.delete(keys, prop);
	noteRootKey(ROOT_DELETES, api, prop);
}

/**
 * Put members a reload kept (see {@link rootWrites}) onto the reloaded api object, over what its modules put there,
 * and note them as written, so the next reload keeps them too (#707). A member deleted at runtime (a null descriptor)
 * is taken off it again and noted as deleted (#1132). A member the reloaded api holds fixed stays as it is.
 * @param {object|Function} api - The reloaded api object.
 * @param {Array<Array<string|symbol|PropertyDescriptor|null>>} writes - `[key, descriptor]` pairs.
 * @returns {void}
 * @internal
 */
function keepRootWrites(api, writes) {
	for (let index = 0; index < writes.length; index++) {
		const key = writes[index][0];
		const descriptor = writes[index][1];
		const current = Reflect.getOwnPropertyDescriptor(api, key);
		if (current !== undefined && !current.configurable) continue;
		if (descriptor === null) {
			if (current !== undefined && !Reflect.deleteProperty(api, key)) continue;
			noteRootKey(ROOT_DELETES, api, key);
			continue;
		}
		// A member only whose attributes code changed takes them, with the value the reload rebuilt.
		const attributesOnly = writes[index][2] === true;
		const kept =
			attributesOnly && current !== undefined && "value" in current && "value" in descriptor
				? { __proto__: null, ...descriptor, value: current.value }
				: descriptor;
		if (!Reflect.defineProperty(api, key, kept)) continue;
		if (attributesOnly) noteRootKey(ROOT_ATTRIBUTES, api, key);
		else forgetRootKey(ROOT_ATTRIBUTES, api, key);
		noteRootKey(ROOT_WRITES, api, key);
	}
}

/**
 * Stamp the values a reload keeps with the placement number the reload ends at: a value written before the reload is written after
 * every entry the reload pushed, so no entry of the reloaded modules reads as placed after it (#1464). The record is
 * one object shared by a written node and every node below it, so one stamp covers them. Done at the reload, not when a lazy
 * node loads what it holds: an add made in between is newer than the write.
 * @param {{own?: Map<*, *>, changed?: Map<*, *>, children?: Map<*, *>}|null} below - What a node kept.
 * @param {number} after - The last placement number given.
 * @param {WeakSet<object>} seen - What was visited.
 * @returns {void}
 * @private
 */
function stampKeptWrites(below, after, seen) {
	if (below === null || below === undefined || typeof below !== "object" || WeakSetMethods.has(seen, below)) return;
	WeakSetMethods.add(seen, below);
	for (let at = 0, groups = [below.own, below.changed]; at < groups.length; at++) {
		const group = groups[at];
		if (!(group instanceof Map)) continue;
		for (let index = 0, list = mapEntriesToArray(group); index < list.length; index++) {
			const value = list[index][1]?.value;
			const node = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
			if (node !== null && holdsHanded(node.____slothletInternal)) node.____slothletInternal.handed.after = after;
		}
	}
	if (below.children instanceof Map)
		for (let index = 0, list = mapEntriesToArray(below.children); index < list.length; index++)
			stampKeptWrites(list[index][1], after, seen);
}

/**
 * The members code wrote onto an api root at runtime and that it still holds, with their descriptors (#707), and the
 * members code deleted from it that it still does not hold, with a null descriptor (#1132).
 * @param {object|Function|null} api - The api object.
 * @returns {Array<Array<string|symbol|PropertyDescriptor|null>>} `[key, descriptor]` pairs.
 * @internal
 */
function rootWrites(api) {
	const writes = [];
	if (api === null || api === undefined) return writes;
	const keys = WeakMapMethods.get(ROOT_WRITES, api);
	for (let index = 0, list = keys === undefined ? [] : setToArray(keys); index < list.length; index++) {
		const descriptor = Reflect.getOwnPropertyDescriptor(api, list[index]);
		if (descriptor !== undefined) listPush(writes, [list[index], descriptor, hasRootKey(ROOT_ATTRIBUTES, api, list[index])]);
	}
	const deleted = WeakMapMethods.get(ROOT_DELETES, api);
	for (let index = 0, list = deleted === undefined ? [] : setToArray(deleted); index < list.length; index++) {
		if (!Objects.hasOwn(api, list[index])) listPush(writes, [list[index], null]);
	}
	return writes;
}

/**
 * What was changed at runtime in a tree, for a reload to keep (#707, #1132): the members written onto and deleted from
 * its root (see {@link rootWrites}), and what was changed in each node at the root's keys and the nodes below it (see
 * `___runtimeWrites` in `unified-wrapper/materialize`), by the root's keys. A member written onto the root that holds
 * a node is kept as that member, not walked.
 * @param {object|Function|null} root - The tree's root.
 * @param {boolean} [rootOnly] - Read only the members written onto and deleted from the root itself, not the nodes below.
 * @returns {{nodes: Map<string, object>, held: Map<string, PropertyDescriptor|undefined>, root: Array<Array<*>>}} The changes in
 *   the root's nodes, by key, what the root held at each of those keys, and the members written onto or deleted from the
 *   root itself.
 * @internal
 */
function treeWrites(root, rootOnly = false) {
	const nodes = new Map();
	const held = new Map();
	const writes = { nodes, held, root: rootWrites(root) };
	if (root === null || root === undefined || rootOnly) return writes;
	for (let index = 0, keys = Objects.keys(root); index < keys.length; index++) {
		const key = keys[index];
		if (key === "slothlet" || key === "shutdown" || key === "destroy") continue;
		let value;
		try {
			value = root[key];
		} catch {
			continue;
		}
		const wrapper = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
		if (wrapper === null || wrapper.____slothletInternal?.userAssigned === true) continue;
		const below = wrapper.___runtimeWrites?.() ?? null;
		if (below === null) continue;
		MapMethods.set(nodes, key, below);
		// What the root held at the key when the changes were read, for a reload to tell a node it replaced from the one they were made on.
		MapMethods.set(held, key, Reflect.getOwnPropertyDescriptor(root, key));
	}
	return writes;
}

/**
 * Put what {@link treeWrites} kept back onto a reloaded tree: the root's members first, over what the modules put
 * there (a node one of them holds is the one written, kept as it was), then each node's at the same key (#707, #1132).
 * A lazy node holds them until it loads.
 * @param {object|Function|null} root - The reloaded tree's root.
 * @param {{nodes: Map<string, object>, root: Array<Array<*>>}} writes - What was kept.
 * @param {object|null} [slothlet] - The instance, whose last placement number the kept values are stamped with (#1464).
 * @returns {void}
 * @internal
 */
function keepTreeWrites(root, writes, slothlet = null) {
	if (root === null || root === undefined) return;
	// The values kept were written before this reload, which placed its entries again: they stand above all of them (#1464).
	const after = slothlet?.handlers?.ownership?.lastRank?.() ?? -1;
	const seen = new WeakSet();
	for (let index = 0; index < writes.root.length; index++) {
		const value = writes.root[index][1]?.value;
		const node = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
		if (node !== null && holdsHanded(node.____slothletInternal)) node.____slothletInternal.handed.after = after;
	}
	for (let index = 0, list = mapEntriesToArray(writes.nodes); index < list.length; index++) stampKeptWrites(list[index][1], after, seen);
	keepRootWrites(root, writes.root);
	for (let index = 0, list = mapEntriesToArray(writes.nodes); index < list.length; index++) {
		let value;
		try {
			value = root[list[index][0]];
		} catch {
			continue;
		}
		const wrapper = value !== null && (typeof value === "object" || typeof value === "function") ? resolveWrapper(value) : null;
		if (wrapper !== null) wrapper.___keepRuntimeWrites?.(list[index][1]);
	}
}

/**
 * The api root's `call`, `apply` or `bind`, where its function inherits the language's: run on the api root, so the
 * call goes through the root's call check (see {@link rootCallCheck}), as `call` on a function node calls the
 * node. What the root's file layer hands out instead runs the module's function itself, past the check. Any other value
 * (a member of the root's own by that name) is answered as it is.
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The key read.
 * @param {*} value - What the root answered for it.
 * @returns {*} The value to hand out.
 * @private
 */
function rootInvoker(slothlet, prop, value) {
	if (typeof slothlet.api !== "function" || typeof prop !== "string" || !(prop in FUNCTION_INVOKERS)) return value;
	const invoker = FUNCTION_INVOKERS[prop];
	if ((layerMethodOriginal(value) ?? value) !== invoker) return value;
	let made = WeakMapMethods.get(ROOT_INVOKERS, slothlet);
	if (made === undefined) WeakMapMethods.set(ROOT_INVOKERS, slothlet, (made = new Map()));
	let fn = MapMethods.get(made, prop);
	if (fn === undefined) {
		fn = { [prop]: (...args) => Reflect.apply(invoker, slothlet.boundApi, args) }[prop];
		MapMethods.set(made, prop, fn);
	}
	return fn;
}

/**
 * A read of a member of the api root, answered as a node answers a read of its member: a file's primitive default
 * export is its value, and a value the reader may not read is refused, by the same gate at the member's name.
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The member's key.
 * @param {*} value - What the root holds under it.
 * @returns {*} What the read answers.
 * @throws {SlothletError} PERMISSION_DENIED when the reader may not read the member.
 * @internal
 */
function rootMemberRead(slothlet, prop, value) {
	if (value !== null && (typeof value === "object" || typeof value === "function")) {
		const node = resolveWrapper(value);
		if (node !== null) {
			// A member that is the root's own function (`tool.me = tool` on the root file's default export) is the root, as
			// `tool.me` is `tool` in plain JS and as the same member one level down is its node (#1060).
			const api = slothlet.api;
			const rootFunction = typeof api === "function" ? (isCompositionLayer(api) ? layerUnderlying(api) : api) : null;
			const impl = node.____slothletInternal.impl;
			if (rootFunction !== null && typeof impl === "function" && (impl === rootFunction || layerUnderlying(impl) === rootFunction)) {
				return slothlet.boundApi;
			}
			// A node is traversal, as at any node; a file's primitive, null or undefined default export is its value,
			// read through the gate.
			if (!node.___holdsValue()) return value;
			const held = node.___heldValue();
			enforceRead(rootGate(slothlet), prop, held);
			return held;
		}
	}
	// The root function's own answers, where the root holds no member by the name: its `prototype` and `toString` hold
	// its code and are checked as a call of the root, and its `name` and `length` are read without a check, as a
	// function node answers each of them (see isBuiltinFunctionMember).
	if (isRootFunctionAnswer(slothlet, prop)) {
		const gate = rootGate(slothlet);
		if (prop !== "name" && prop !== "length") enforceCodeMember(gate, value);
		// The `prototype` is handed out as a function node hands its own: its `constructor` is the root.
		if (prop === "prototype") return prototypeForReader(gate, value, "prototype");
		return value;
	}
	// The root function's `call`, `apply` and `bind` call the root through its check, as a function node's call the node.
	if (typeof value === "function") {
		const invoker = rootInvoker(slothlet, prop, value);
		if (invoker !== value) return invoker;
	}
	// Only data the root holds as a member is gated: a node read off the root is traversal, as at any node. Every
	// member the root holds is checked, enumerable or not, string key or symbol (#1484), as a member of any node is;
	// the framework's own protocol symbols are read as plain JS reads them, whatever the rules say.
	if (isTerminalData(value) && readsGated(slothlet) && !(typeof prop === "symbol" && SetMethods.has(protocolSymbols, prop))) {
		const descriptor = Objects.getOwnPropertyDescriptor(slothlet.api, prop);
		if (descriptor !== undefined && typeof descriptor.get !== "function") enforceRead(rootGate(slothlet), prop, value);
	}
	return value;
}

/**
 * The module a description of a root accessor is made for, resolved once and passed along within that one synchronous
 * description: its `get` and its `set` are decided for the same reader. Nothing keeps it. `null` while the system is
 * off, and where the context manager names no module (the host, code told by its frames, or a tie), which every
 * decision then resolves for itself.
 * @param {object} slothlet - The instance.
 * @returns {{store: object|null|undefined, identity: object}|null} The reader, with the store it was read on.
 * @private
 */
function rootDescriber(slothlet) {
	if (!slothlet.handlers?.permissionManager?.isEnabled()) return null;
	const contextManager = slothlet.contextManager;
	const identity = contextManager?.getCallerIdentity?.(slothlet.instanceID);
	if (!identity?.currentWrapper || identity.unresolved) return null;
	return { store: contextManager.tryGetContext?.(slothlet.instanceID), identity };
}

/**
 * The api root's description of a member, as a node describes its own: none for a data value the reader may not
 * read, a file's primitive default export described by its value, and an accessor described by
 * {@link rootReaderDescriptor} — a getter that refuses at its call to a reader the read refuses, and the setter
 * handed out by the write check the assignment runs (#1484, #1793).
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The member's key.
 * @param {PropertyDescriptor} descriptor - The api root's own descriptor of it.
 * @param {boolean} [describeSet=true] - Whether the accessor's setter is decided for the reader. Only a decision of
 *   the value withheld (see {@link rootWithheld}) asks without it: what it answers never depends on the setter.
 * @returns {PropertyDescriptor|undefined} The description.
 * @internal
 */
function rootMemberDescriptor(slothlet, prop, descriptor, describeSet = true) {
	// Whether the reader is the host, where deciding the redaction answers it: unknown otherwise.
	let host = null;
	const by = "value" in descriptor ? null : rootDescriber(slothlet);
	if (readsGated(slothlet)) {
		const gate = rootGate(slothlet);
		host = by === null && isHostRead(gate);
		const decided = host && !slothlet.handlers.permissionManager.isPrivateTarget(String(prop));
		// The root function's own `name` and `length` are described as they are read, without a check (see
		// rootMemberRead); a member the root lists by that name is the module's and is decided as any other.
		const builtin = typeof slothlet.api === "function" && isLanguageNameDescriptor(prop, descriptor);
		if (!decided && !builtin && isReadRedacted(gate, prop)) return undefined;
	}
	// An accessor is described by what each of its halves is decided (see rootReaderDescriptor).
	if (!("value" in descriptor)) {
		const handed = rootReaderDescriptor(slothlet, prop, descriptor, false, describeSet, host, by);
		if (handed !== descriptor) return handed;
	}
	// The root function's own `prototype` and `toString`, described only to a reader that may call the root, as a function
	// node describes its own.
	if (isRootFunctionAnswer(slothlet, prop) && prop !== "name" && prop !== "length") {
		const gate = rootGate(slothlet);
		if (isCodeMemberWithheld(gate, descriptor)) return undefined;
		if (prop === "prototype" && "value" in descriptor)
			return { __proto__: null, ...descriptor, value: prototypeForReader(gate, descriptor.value, "prototype") };
		return descriptor;
	}
	const value = descriptor.value;
	if (!("value" in descriptor) || value === null || (typeof value !== "object" && typeof value !== "function")) return descriptor;
	const node = resolveWrapper(value);
	return node !== null && node.___holdsValue() ? { __proto__: null, ...descriptor, value: node.___heldValue() } : descriptor;
}

/**
 * Whether the api root withholds a member from the reader's description: the root holds it, and describes it to the
 * reader as it describes no member (see {@link rootMemberDescriptor}), which it does for a value the reader may
 * not read and for the root function's own code a reader may not call. A closed root must still describe the key, so it
 * is described with its value withheld.
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The member's key.
 * @returns {boolean} True when the value is withheld.
 * @internal
 */
function rootWithheld(slothlet, prop) {
	const held = slothlet.api ? Objects.getOwnPropertyDescriptor(slothlet.api, prop) : undefined;
	return held !== undefined && rootMemberDescriptor(slothlet, prop, held, false) === undefined;
}

/**
 * Record an instance's api root proxy, so a write the framework makes to it is its own (see {@link frameworkWrite}).
 * @param {object} root - The root proxy.
 * @returns {object} `root`.
 * @internal
 */
function registerRoot(root) {
	WeakSetMethods.add(ROOT_PROXIES, root);
	return root;
}

/**
 * What the api root's target holds for a member once the invariants bind it there: a file's primitive default export
 * as its value, as a read of it answers, and anything else as the root holds it. An accessor the target holds is held
 * with the host's own halves: the target is what the engine compares a definition against, so a member a close pins
 * or a definition fixes keeps exactly what the host named, and the host's own redefinition of it answers like plain
 * JavaScript (#1921). What a reader is handed instead is decided where the description is answered (see
 * {@link rootReaderDescriptor}).
 * @param {PropertyDescriptor} descriptor - The api's own descriptor of the member.
 * @param {object|null} [slothlet=null] - The instance, to hold the root function's own code members as stand-ins.
 * @param {string|symbol|null} [prop=null] - The member's key.
 * @param {object|Function|null} [target=null] - The root proxy's target, whose stand-in for the same value is kept.
 * @returns {PropertyDescriptor} The descriptor the target holds.
 * @private
 */
function rootShellDescriptor(descriptor, slothlet = null, prop = null, target = null) {
	const value = descriptor.value;
	if (!("value" in descriptor) || value === null || (typeof value !== "object" && typeof value !== "function")) return descriptor;
	// The root function's own `prototype` or `toString`, fixed read-only, is held as a stand-in every holder may be
	// described (see pinnedCodeMember). The one the target holds already for the same value is kept: the same definition
	// made again changes nothing, as on a function, where a new stand-in would be a new value the fixed member refuses.
	if (slothlet !== null && descriptor.writable === false && isRootFunctionAnswer(slothlet, prop) && pinsAsCode(value, slothlet)) {
		const pinned = target !== null ? Reflect.getOwnPropertyDescriptor(target, prop) : undefined;
		if (pinned !== undefined && "value" in pinned && pinned.value !== value && behindPinnedCode(pinned.value) === value)
			return { __proto__: null, ...descriptor, value: pinned.value };
		return { __proto__: null, ...descriptor, value: pinnedCodeMember(rootGate(slothlet), value) };
	}
	const impl = resolveWrapper(value)?.____slothletInternal.impl;
	return isHeldPrimitive(impl) ? { __proto__: null, ...descriptor, value: impl } : descriptor;
}

/**
 * Whether the api root takes a member under a key: any key while it is open, and once closed only one it holds, as a
 * closed object takes. The target is what tells: a function root's api stays open (see {@link rootClose}).
 * @param {object|Function} target - The root proxy's target.
 * @param {string|symbol} prop - The key.
 * @returns {boolean} Whether a member may be set or defined under it.
 * @internal
 */
function rootTakesKey(target, prop) {
	return Reflect.isExtensible(target) || hasOwn(target, prop);
}

/**
 * The node the api root holds in place of an object or function the host assigns or defines on it, as one assigned
 * through `self` (see ApiManager#setOwnedProperty) and one assigned on any node (wrap-on-set) is held: read, listed
 * and serialized at the member's name, written only by who owns it, called only by who may call it. A node of the
 * api's own written here (a proxy of it, `api.held = api.m.def`) is held as a node fronting it (#1394):
 * reads and writes through the member are the fronted node's own, its traps deciding, and the member is a node of
 * its own, not the node it fronts. `null` for a value held as it is: a primitive, a built-in data object, a foreign
 * proxy, a node itself, a framework key, and any assignment the framework makes itself or during a build.
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The member's key.
 * @param {*} value - The value assigned.
 * @param {object|null} [writer=null] - The module the change is made as (see `rootChangeWriter`): the node carries its
 *   identity, so what runs of the value runs as that module (#2281). Null for the host's own.
 * @returns {object|null} The node's proxy, or `null`.
 * @private
 *
 * @example
 * api.ownNothing = { a: 1 }; // the root holds a node at `ownNothing`; a module reads `self.ownNothing.a` under its rules
 */
function rootMemberNode(slothlet, prop, value, writer = null) {
	if (typeof prop !== "string" || SetMethods.has(SELF_FRAMEWORK_ROOTS, prop) || isFrameworkReservedKey(prop)) return null;
	if (slothlet.____buildDepth > 0 || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi)) return null;
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return null;
	// A node's own proxy (a slothlet wrapper's) is held as a node fronting it (#1394). Any other proxy, and
	// a value held as it is (a built-in data object, a node itself), is not held as a node.
	if (!(util.types.isProxy(value) && resolveWrapper(value) !== null)) {
		if (util.types.isProxy(value) || resolveWrapper(value) !== null || UnifiedWrapper._staysValue(value)) return null;
	}
	// Whoever places the value — the host or a module, by assignment or definition — is who its node carries
	// (#2281, #2541): a function, a plain object and a class instance alike, and a Proxy a node fronts. What runs
	// of the value later runs as that module, whoever calls it — an instance's method node takes the instance's
	// own module when it is first read. A value that is already a node's proxy of another path is held as a node
	// fronting it (#1394), and an instance it stands for carries no module of the placer: what runs of it is its
	// own code's to answer, so the front carries none either (#2281). Storing a value runs no code of it:
	// slothlet's own layers come off by its own records, and a Proxy is asked nothing.
	const held = writer === null ? null : behindLayers(value);
	const carried = writer === null || (resolveWrapper(value) !== null && !util.types.isProxy(held) && isClassInstance(held)) ? null : writer;
	const node = new UnifiedWrapper(slothlet, {
		mode: slothlet.config?.mode ?? "eager",
		apiPath: prop,
		moduleID: carried?.____slothletInternal?.moduleID ?? null,
		isCallable: typeof value === "function",
		sourceFolder: carried?.____slothletInternal?.sourceFolder ?? null
	});
	// What the host assigns to the root is data, as an object assigned on any node is (#826).
	node.____slothletInternal.assignedData = true;
	// What the host assigns to the root is a value the api was handed: the set records it with the impl it holds (#1464).
	node.___setImpl(value, null, false, false, false, handedNow(slothlet));
	return node.___createProxy();
}

/**
 * A member the api root's target holds fixed (non-configurable), as the invariants require it be reported, once the
 * reader may read it: a read-only value is checked as a read of the member and handed as the target holds it, a
 * writable one is the api's current value as a read answers it.
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The member's key.
 * @param {PropertyDescriptor} fixed - The target's own descriptor.
 * @param {boolean} described - Whether the descriptor is asked for (rather than the value read).
 * @returns {*} The value read, or the descriptor.
 * @throws {SlothletError} PERMISSION_DENIED when the reader may not read the member, or a loading file's top level takes
 *   a node a rule could refuse it a call through (#1716).
 * @internal
 */
function rootFixedMember(slothlet, prop, fixed, described) {
	if (!("value" in fixed)) {
		// A fixed accessor's description reports the halves the target holds, exactly as they are held: the engine
		// holds a proxy whose target carries the member fixed to that report, so no reader's own answer may differ
		// here (#1921). What a reader is handed instead is decided where `self` answers, over a target of its own
		// (see {@link rootReaderDescriptor} at describeOwn, and the closed self's own target). A read of it is still
		// a read of the member, refused before its getter runs (#1484).
		if (described) return fixed;
		const decision = rootHalfDecision(slothlet, prop, fixed, "get");
		if (decision?.allowed === false) refuseRootAccessor(slothlet, prop, decision);
		const answer = Reflect.get(slothlet.api, prop);
		// A node a fixed getter answers with is taken off the closed root as a fixed member is.
		enforceLoadClosedRead(rootGate(slothlet), answer);
		return answer;
	}
	if (!fixed.writable) {
		// A stand-in for the root function's code is described to anyone: each use of it is checked.
		if (described && WeakMapMethods.has(PINNED_CODE_MEMBERS, fixed.value)) return fixed;
		const value = behindPinnedCode(fixed.value);
		rootMemberRead(slothlet, prop, value);
		enforceLoadClosedRead(rootGate(slothlet), value);
		return described ? fixed : fixed.value;
	}
	// A writable member is described with the value the reader may not read withheld, as a node describes one (#825).
	if (described && rootWithheld(slothlet, prop)) return { __proto__: null, ...fixed, value: undefined };
	const value = rootMemberRead(slothlet, prop, slothlet.api[prop]);
	enforceLoadClosedRead(rootGate(slothlet), value);
	return described ? { __proto__: null, ...fixed, value } : value;
}

/**
 * A member of the api root as its hook shows it to a module: the framework's namespace as its own hook shows it (only
 * what the module may read), a function of the framework's by the form of the function behind the module's view of it,
 * and anything else as {@link inspectSafe} shows it, a form shown unquoted as `util.inspect` shows one.
 * @param {*} value - The member, read through the module's view of the root.
 * @param {Array<*>} args - The hook's arguments.
 * @param {object} slothlet - The instance.
 * @returns {*} What is shown.
 * @private
 */
function rootMemberShown(value, args, slothlet) {
	const behind =
		value !== null && (typeof value === "object" || typeof value === "function")
			? WeakMapMethods.get(FRAMEWORK_VIEW_TARGETS, value)
			: undefined;
	if (behind !== undefined && typeof value === "object") return value;
	const safe = inspectSafe(value, args, true, slothlet);
	if (typeof safe !== "string" || safe === value) return safe;
	return inspectLabel(typeof behind === "function" ? codeLabel(behind) : safe);
}

/**
 * What the api root shows to `util.inspect`, as a node shows its own: its members, read through the root as the reader
 * may read them (a member it may not read left out; to a module, its code by its form), and for a function root its
 * function's form beside them, a label that runs nothing.
 * @param {object} slothlet - The instance.
 * @param {Array<*>} args - The hook's arguments (`depth`, `options`, `inspect`).
 * @returns {*} What is shown.
 * @private
 */
function rootInspectShown(slothlet, args) {
	// A module is shown the root as its own view of it reads it, and the module's code by its form (as a node shows it),
	// so the hook, which a read of the root hands out, gives the module nothing it could not read.
	const reader = selfModuleReader(slothlet);
	if (reader) return textAnswer(slothlet, args, () => rootShown(slothlet, args, reader));
	return rootShown(slothlet, args, null);
}

/**
 * What {@link rootInspectShown} shows, before a module's answer is written out as text.
 * @param {object} slothlet - The instance.
 * @param {Array<*>} args - The hook's arguments.
 * @param {object|null} reader - The module reading, or null for the host.
 * @returns {*} What is shown.
 * @private
 */
function rootShown(slothlet, args, reader) {
	const root = reader ? selfRootView(slothlet, reader) : slothlet.boundApi;
	const shown = {};
	for (let ofIndex = 0, ofList = Objects.keys(root); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		try {
			const member = root[key];
			// A member that is the root itself (`tool.me = tool`, #1060) is shown as the root it is: the render has it in
			// its seen-set already, so it marks the repeat, as plain JS shows it, and an ask of the root again is answered
			// from the cache (#1275) — where the members object itself would be held by the form that carries it, and no
			// ask would ever compare equal to the last.
			const isRoot = member === root || member === slothlet.boundApi;
			shown[key] = isRoot ? root : reader ? rootMemberShown(member, args, slothlet) : member;
		} catch (error) {
			if (error?.code !== "PERMISSION_DENIED") throw error;
		}
	}
	const api = slothlet.api;
	if (typeof api !== "function") return inspectStable(root, shown, (members) => members);
	const shownImpl = isCompositionLayer(api) ? layerUnderlying(api) : api;
	const label = codeLabel(shownImpl);
	if (Objects.keys(shown).length === 0) return label;
	// A function root shows its members on its form, as a node does (see values' inspect shown): `util.inspect`
	// renders the form the way it renders the same function with the same members in plain JS (#1286), and a member
	// reaching the root again — one of its own or one a member of a member holds — is answered with the same form,
	// which the render walking it holds in its seen-set, so the engine marks the repeat where plain JS marks it
	// (#1306). Composed, the label and members printed the whole root a second time under the member that reaches
	// it, where plain JS opens with `<ref *1>` and marks each repeat (#1275).
	return inspectStable(root, shown, (members) => inspectForm(shownImpl, members));
}

/**
 * Give the api root proxy's target the `util.inspect` hook a node's target has (see {@link defineProxyInspect}):
 * Node inspects a Proxy's target, not what its traps report, so without it the root shows as its empty stand-in.
 * @param {object} slothlet - The instance.
 * @param {object|Function} target - The root proxy's target.
 * @returns {void}
 * @internal
 */
function defineRootInspect(slothlet, target) {
	Objects.defineProperty(target, util.inspect.custom, {
		__proto__: null,
		value: registerInspectHook(function (...args) {
			return rootInspectShown(slothlet, args);
		}),
		writable: false,
		enumerable: false,
		configurable: true
	});
}

/**
 * Close the api root (`Object.preventExtensions`, and so `Object.seal` / `Object.freeze`), as closing the api object:
 * the api itself is closed, and each member it holds is copied onto the root proxy's target, which is closed too, so the
 * root lists, describes and reads them as the invariants then require. Only the root closes: its members, slothlet's
 * namespace and every prototype stay as they are. Module code may not close it: closing it pins slothlet's own members.
 * @param {object} slothlet - The instance.
 * @param {object|Function} target - The root proxy's target.
 * @param {boolean} isCallable - Whether the root is a function, whose prototype the root reports as its own.
 * @param {object|Function|null} [prototype] - A function root's prototype, which its target takes.
 * @param {object|Function} [api] - The api closed: the instance's, also in a run that has a tree of its own.
 * @returns {boolean} Whether the root is closed.
 * @throws {SlothletError} When module code may not change the root (see {@link assertRootChange}).
 * @internal
 */
function rootClose(slothlet, target, isCallable, prototype, api = slothlet.api) {
	// Closing a root already closed changes nothing, as on a plain object.
	if (!Reflect.isExtensible(target)) return true;
	assertRootChange(slothlet, null);
	// A caller that may write the root (the host, the module that owns the whole tree) is told the root's structure stays
	// open; one that may not has been told so by the check above.
	refuseStructureClose(slothlet, "STRUCTURE_CLOSE_WHERE_CLOSING_ROOT", "");
	// The root holds slothlet's namespace and root functions, which closing it would pin with it: module code may not
	// change them (the built-in write rules), so it may not close the root. Refused before anything closes.
	for (const name of setValues(SELF_FRAMEWORK_ROOTS)) if (hasOwn(api, name)) assertRootChange(slothlet, name);
	if (isCallable) fixRootPrototype(slothlet, target, "prototype");
	// A function root's api is a layer over its module's function, kept open so the function is not changed: the target
	// alone closes then, and from then on holds the keys the root has (see rootTakesKey).
	if (!Reflect.preventExtensions(api) && !isCompositionLayer(api)) return false;
	// A closed root reports its target's prototype (invariant): a function root's is its function's, or the one the
	// root was given, which an object root's target holds already. One it was given is held as the view every holder of
	// the closed root reads it through (see rootPrototypeFor).
	if (isCallable || prototype !== undefined) Reflect.setPrototypeOf(target, prototype);
	for (let ofIndex = 0, ofList = Reflect.ownKeys(api); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		Reflect.defineProperty(target, key, rootShellDescriptor(Reflect.getOwnPropertyDescriptor(api, key), slothlet, key, target));
	}
	return Reflect.preventExtensions(target);
}

/**
 * Fix a function root's own `prototype` on the root's target, as a function holds it: writable, and neither enumerable nor
 * configurable. The api the root fronts is a layer that reports every member configurable, so the root answers a
 * description, a removal or a definition of it from the target, which holds it fixed from the first of them (#1652).
 * @param {object} slothlet - The instance.
 * @param {object|Function} target - The root proxy's target.
 * @param {string|symbol} prop - The member's key.
 * @returns {void}
 * @private
 */
function fixRootPrototype(slothlet, target, prop) {
	if (prop !== "prototype" || typeof target !== "function" || !Reflect.isExtensible(target) || hasOwn(target, prop)) return;
	const api = slothlet.api;
	if (!isCompositionLayer(api) || !layerForwards(api, prop)) return;
	const held = Reflect.getOwnPropertyDescriptor(layerUnderlying(api), prop);
	// A class's read-only `prototype` is not held: it is one value only until the next reload, and the root describes it as a
	// class node does.
	if (held === undefined || !("value" in held) || held.configurable !== false || held.writable !== true) return;
	// The value is never read from the target: it is described and read through the root, as the invariants allow.
	Reflect.defineProperty(target, prop, {
		__proto__: null,
		value: undefined,
		writable: true,
		enumerable: false,
		configurable: false
	});
}

/**
 * A root's listing with the keys its target holds fixed (non-configurable) added when the listing left them out: the
 * invariants require every such key to be listed. A function root's `prototype`, pinned on the target before a reload gave
 * the root another kind (an arrow, an object), is one: it stays listed, and described as it was pinned.
 * @param {object|Function} target - The root proxy's target.
 * @param {Array<string|symbol>} keys - The keys the root lists.
 * @returns {Array<string|symbol>} The keys, the fixed ones included.
 * @private
 */
function withFixedKeys(target, keys) {
	let listed = keys;
	for (let ofIndex = 0, ofList = Reflect.ownKeys(target); ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (ArrayMethods.includes(listed, key) || Reflect.getOwnPropertyDescriptor(target, key)?.configurable !== false) continue;
		if (listed === keys) listed = listCopy(keys);
		listPush(listed, key);
	}
	return listed;
}

/**
 * The `prototype` the root's function holds fixed (non-configurable): a function's, which the root's target holds from the
 * first description, or a class's, which the target never holds (it is one value only until the next reload, and the root
 * describes it as a class node does) but the root refuses to remove or change as the class does.
 * @param {object} slothlet - The instance.
 * @param {object|Function} target - The root proxy's target.
 * @returns {PropertyDescriptor|undefined} What is held fixed, or undefined.
 * @private
 */
function fixedPrototypeOf(slothlet, target) {
	const pinned = Reflect.getOwnPropertyDescriptor(target, "prototype");
	if (pinned !== undefined) return pinned.configurable === false ? pinned : undefined;
	const api = slothlet.api;
	if (typeof target !== "function" || !isCompositionLayer(api) || !layerForwards(api, "prototype")) return undefined;
	const held = Reflect.getOwnPropertyDescriptor(layerUnderlying(api), "prototype");
	return held !== undefined && "value" in held && held.configurable === false ? held : undefined;
}

/**
 * Whether the target holds the root function's `prototype` fixed and refuses a definition that would change what is fixed:
 * made configurable or enumerable, made an accessor, or changed once read-only (#1652).
 * @param {PropertyDescriptor|undefined} fixed - What the root's function holds fixed (see {@link fixedPrototypeOf}).
 * @param {PropertyDescriptor} descriptor - The definition.
 * @param {*} current - The value the root holds now.
 * @returns {boolean} Whether the definition is refused.
 * @private
 */
function refusesFixedPrototype(fixed, descriptor, current) {
	if (fixed === undefined || fixed.configurable) return false;
	if (descriptor.configurable === true || descriptor.enumerable === true || "get" in descriptor || "set" in descriptor) return true;
	if (fixed.writable) return false;
	// The value read back from the root is the stand-in the target holds for it (see rootShellDescriptor): it is the same value.
	return descriptor.writable === true || ("value" in descriptor && !Objects.is(behindPinnedCode(descriptor.value), current));
}

/**
 * The value a definition names for a member the api root holds fixed, as the member holds it: the stand-in the target
 * holds for the member's value (see {@link rootShellDescriptor}), read back from the root, names that value (#1737).
 * Any other value, and any value for a member not fixed, is itself.
 * @param {*} value - The value the definition names.
 * @param {PropertyDescriptor|undefined} fixed - The api object's own descriptor of the member when it is non-configurable.
 * @returns {*} The value the definition names.
 * @private
 */
function heldValueNamed(value, fixed) {
	if (fixed === undefined || !("value" in fixed) || value === fixed.value) return value;
	return Objects.is(behindPinnedCode(value), fixed.value) ? fixed.value : value;
}

/**
 * Whether a definition is one a non-configurable member refuses, as `Object.defineProperty` refuses it on a plain
 * object: made configurable, its enumerability changed, turned from a value into an accessor, or, once read-only,
 * made writable or given another value (#1737).
 * @param {PropertyDescriptor|undefined} fixed - The api object's own descriptor of the member when it is non-configurable.
 * @param {PropertyDescriptor} descriptor - The definition, its value as the member holds it (see {@link heldValueNamed}).
 * @returns {boolean} Whether it is refused.
 * @private
 */
function refusedByFixedMember(fixed, descriptor) {
	if (fixed === undefined) return false;
	if (descriptor.configurable === true || ("enumerable" in descriptor && !descriptor.enumerable !== !fixed.enumerable)) return true;
	if (!("value" in fixed)) return "value" in descriptor || "writable" in descriptor;
	if ("get" in descriptor || "set" in descriptor) return true;
	if (fixed.writable) return false;
	return descriptor.writable === true || ("value" in descriptor && !Objects.is(descriptor.value, fixed.value));
}

/**
 * The descriptor the root's target holds for a member a definition fixes, holding the very value the definition named
 * where it named the code the target would otherwise hold a stand-in for: the language requires a fixed member to be
 * reported as defined, so a stand-in for a value the definition named is a value it refuses (#1737). A stand-in the
 * definition itself named (the value read back), a definition naming no value, and any member left writable or
 * configurable keep the descriptor as it is.
 * @param {PropertyDescriptor} shell - The descriptor the target would hold (see {@link rootShellDescriptor}).
 * @param {PropertyDescriptor} defined - The definition as the root's trap was handed it.
 * @returns {PropertyDescriptor} The descriptor the target holds.
 * @private
 */
function shellHoldingNamed(shell, defined) {
	if (!("value" in defined) || shell.configurable !== false || shell.writable !== false || !("value" in shell)) return shell;
	const named = defined.value;
	if (shell.value === named || behindPinnedCode(shell.value) !== named) return shell;
	return { __proto__: null, ...shell, value: named };
}

/**
 * Whether a change to the api root is the framework's own or the build's, which no rule checks and nothing records: a
 * change the host makes while a full reload builds the new copy is the host's, though the build is running.
 * @param {object} slothlet - The instance.
 * @returns {boolean} Whether the change is the framework's own.
 * @private
 */
function isOwnRootWrite(slothlet) {
	return inRootBuild(slothlet) || MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi);
}

/**
 * Whether a change to the api root is made by a build under way: code outside a reload's build (the host, or module code
 * it calls) changes the root as its own while a full reload builds. Only a full reload: during an add or a path,
 * module-id or `"."` reload such a change counts as the build's (#1408).
 * @param {object} slothlet - The instance.
 * @returns {boolean} Whether a build makes the change.
 * @private
 */
function inRootBuild(slothlet) {
	return slothlet.____buildDepth > 0 && slothlet[HOST_IN_RELOAD]?.() !== true;
}

/**
 * Place, replace or delete one member of the api root: the one path every way of changing a root member takes (#1717).
 * Assignment, `Reflect.set` and `Object.assign` reach it through the root's `set` trap; `Object.defineProperty`,
 * `Object.defineProperties`, `Reflect.defineProperty` and `__defineGetter__` through its `defineProperty` trap; `delete`
 * and `Reflect.deleteProperty` through its `deleteProperty` trap; a module's `self`, a root view and a run's `self`
 * through those traps in turn (see ApiManager#placeRootMember). It answers as the same change on a plain object answers
 * (`false` for a closed root or a read-only member), and does each part of the change once, in order: the write check,
 * the node an object or function is held as, the run's own record in a full-isolation run, the owner, the api object
 * and the root's target together, the created-member and reload records, and the lifecycle event.
 * @param {object} slothlet - The instance.
 * @param {object|Function} target - The root proxy's target.
 * @param {function(): void} barrier - Saves the root's members for the runs open on it, before the change.
 * @param {string|symbol} prop - The member's key.
 * @param {{op: "set", value: *}|{op: "define", descriptor: PropertyDescriptor}|{op: "delete"}} change - The change.
 * @returns {boolean} Whether it was made.
 * @throws {SlothletError} When module code may not change the member (see {@link assertRootChange}), and
 *   PERMISSION_MEMBER_FIXED_OBJECT for an object or function defined fixed while permissions are on.
 * @internal
 */
function placeRootMember(slothlet, target, barrier, prop, change) {
	const op = change.op;
	// With no api (shut down), a set and a delete answer true and a definition false, as the traps always have.
	if (!slothlet.api) return op !== "define";
	barrier();
	// A member changed can be one a front's path answers by (see `pathPlace` in run): its cache answers by it.
	slothlet._bumpFrontEpoch();
	const api = slothlet.api;
	let descriptor = op === "define" ? change.descriptor : undefined;
	// A definition that changes nothing (freezing a root already frozen) is no write, as on a node (#667).
	if (op === "define" && !Reflect.isExtensible(target) && isUnchangingDefinition(target, prop, descriptor)) return true;
	// 1. The write check, once. A member that does not exist yet (#1552, judged in PermissionManager#resolveAccess) and a
	// level that allows creating a member only (#1717) are decided inside it.
	assertRootChange(slothlet, prop);
	// A definition that names a getter or a setter and fixes a root accessor non-configurable is refused while the
	// permission system is on (#1793): the host may not fix an accessor in one step. A seal or a freeze names no half,
	// so a close passes, and so does `configurable: false` named alone on an existing accessor — what that leaves is
	// answered where the description is (see {@link rootReaderDescriptor}). A member the invariants already bind is the
	// engine's to judge: a definition it takes fixes nothing new, so the host's redefinition of an accessor a close
	// pinned answers like plain JavaScript.
	if (op === "define") refuseFixedAccessorDefinition(slothlet, prop, descriptor, api);
	// A change the root refuses pins nothing: the function root's own `prototype` is fixed once the change is allowed.
	if (op !== "set") fixRootPrototype(slothlet, target, prop);
	// The root function's own `prototype`, fixed on the target, refuses a removal, as a function's does (#1652).
	if (op === "delete")
		return prop === "prototype" && fixedPrototypeOf(slothlet, target) !== undefined ? false : deleteRootMember(slothlet, target, api, prop);
	// The root function's own `prototype`, fixed on the target, refuses what a function's refuses (#1652).
	const fixedHeld = op === "define" && prop === "prototype" ? fixedPrototypeOf(slothlet, target) : undefined;
	// The current value is read only for that member: reading any other would run an accessor member's getter.
	if (fixedHeld !== undefined && refusesFixedPrototype(fixedHeld, descriptor, Reflect.get(api, prop))) return false;
	// A read-only one (a class's) takes no definition the check above let through: what is left changes nothing.
	// A root that holds no fixed `prototype` on its target (a class's, described configurable) cannot be made non-configurable.
	if (fixedHeld !== undefined && !fixedHeld.writable) {
		return !(descriptor.configurable === false && Reflect.getOwnPropertyDescriptor(target, prop)?.configurable !== false);
	}
	const fixedPrototype = fixedHeld !== undefined && Reflect.getOwnPropertyDescriptor(target, prop)?.configurable === false;
	// 2. A name with the framework's prefix is absorbed as a node's change absorbs it (see absorbsFrameworkName).
	if (op === "set") {
		if (isFrameworkMemberName(prop)) return true;
	} else {
		const absorbed = absorbsFrameworkName(target, prop, descriptor);
		if (absorbed !== undefined) return absorbed;
		// A definition that fixes a member (non-configurable, or a new member with `configurable` left out) closes api
		// structure: refused, once the caller is one that may write the member.
		if (isFixedDefinition(api, prop, descriptor)) refuseStructureClose(slothlet, "STRUCTURE_CLOSE_WHERE_DEFINE_ROOT", prop);
	}
	// What the change stores, a view `self` handed out unwrapped to the node it stands for, taken before the node the root
	// holds it as is made: the record of a created member keeps the value itself (see ApiManager#recordCreated).
	// A fixed member's value read back from the root is the stand-in the target holds for it (see rootShellDescriptor): a
	// definition naming it names the value the member holds, as a function's own member read back is that member (#1737).
	let value;
	let fixedCurrent;
	if (op === "set") value = unwrapStoredView(change.value);
	else if ("value" in descriptor) {
		fixedCurrent = Reflect.getOwnPropertyDescriptor(api, prop);
		if (fixedCurrent !== undefined && fixedCurrent.configurable) fixedCurrent = undefined;
		descriptor = { __proto__: null, ...descriptor, value: heldValueNamed(unwrapStoredView(descriptor.value), fixedCurrent) };
		value = descriptor.value;
	}
	// A node a delete or a removal took off the tree stands for nothing: storing it at the root is refused, as a node's trap
	// refuses it. A fresh value at the key works, and the build's and the framework's own writes are not a put-back.
	if (!isOwnRootWrite(slothlet) && op !== "delete") {
		const incoming = op === "set" ? value : "value" in descriptor ? descriptor.value : undefined;
		slothlet.handlers.apiManager.refuseRetiredPutBack(incoming);
	}
	// 3. What the language refuses: a key only the target holds (its inspect hook) is the target's own; a closed root takes
	// no new key.
	if (op === "define" && !hasOwn(api, prop) && hasOwn(target, prop)) {
		const placed = Reflect.defineProperty(target, prop, descriptor);
		if (placed) mirrorClosedSelfTarget(slothlet, target, prop, descriptor);
		return placed;
	}
	if (!rootTakesKey(target, prop)) return false;
	// Who the change is made as, read before the node is built, for the node and for the owner record below.
	const own = isOwnRootWrite(slothlet);
	const named = typeof prop === "string" && !SetMethods.has(SELF_FRAMEWORK_ROOTS, prop);
	const writerRead = named && !own;
	const caller = writerRead ? rootChangeWriter(slothlet) : null;
	// 4. The node an object or function is held as, built once. A definition that fixes the value (read-only and
	// non-configurable) is not wrapped: the language requires the root to hand that value out as defined. A fixed
	// accessor is refused above while the permission system is on (#1793).
	let stored = value;
	if (op === "set") {
		// A node's proxy a write hands in that was made for this very path (the api manager stores a member it
		// just wrapped through this trap) is the member's own node: stored as it is. A node's proxy of another
		// path (`api.held = api.m.def`) is held as a node fronting it (#1394).
		const arriving = resolveWrapper(value);
		const ownNode = arriving !== null && typeof prop === "string" && arriving.____slothletInternal.apiPath === prop;
		stored = ownNode ? value : (rootMemberNode(slothlet, prop, value, caller) ?? value);
	} else if ("value" in descriptor) {
		// A fixed member takes no definition that would change it, as on a plain object: answered before the rule below,
		// which judges only a definition the member could take (#1737).
		if (refusedByFixedMember(fixedCurrent, descriptor)) return false;
		const current = Reflect.getOwnPropertyDescriptor(api, prop);
		// A member the target holds fixed (the root function's own `prototype`) stays fixed whatever the api object says.
		const configurable =
			Reflect.getOwnPropertyDescriptor(target, prop)?.configurable !== false &&
			("configurable" in descriptor ? descriptor.configurable : (current?.configurable ?? false));
		const writable = "writable" in descriptor ? descriptor.writable : current && "value" in current ? current.writable : false;
		// The value a fixed member already holds, named again, fixes nothing new: judged as a definition naming none.
		const unchanged = fixedCurrent !== undefined && "value" in fixedCurrent && Objects.is(fixedCurrent.value, value);
		if (!configurable && !writable && !unchanged) refuseFixedObjectDefinition(slothlet, "", prop, value);
		// A node's proxy a definition hands in that was made for this very path is the member's own node: held as
		// it is. A node's proxy of another path is held as a node fronting it (#1394).
		const arriving = resolveWrapper(value);
		const own = arriving !== null && typeof prop === "string" && arriving.____slothletInternal.apiPath === prop;
		const node = (configurable || writable) && !own ? rootMemberNode(slothlet, prop, value, caller) : null;
		if (node !== null) descriptor = { __proto__: null, ...descriptor, value: node };
		stored = descriptor.value;
	}
	// 5. A full-isolation run's `self` keeps what it changes on the root in its own record (see runWrite). For an
	// assignment the record's decision is read before the pending write is taken: takeRunWrite clears the pending,
	// so reading it after would answer undefined for every write (#1601). A member the record holds read-only, or
	// as an accessor with no setter, takes no write; one it holds writable takes it whatever the root holds; and
	// for a member the record has nothing for, the root decides as it does outside a run. A definition is judged by
	// what the member can take, not by its writability, as a definition on a plain object is — the checks above
	// answer it, and the record keeps what they let through.
	const recordWritable = op === "set" ? pendingRunWriteRecord(slothlet.boundApi, prop) : undefined;
	// Read before takeRunWrite clears the pending (see the record's decision above).
	const runOpening = op === "set" ? pendingRunOpeningDescriptor(slothlet.boundApi, prop, prop) : undefined;
	const runSink = takeRunWrite(slothlet.boundApi, prop);
	if (runSink !== null) {
		// The one decision every route that sinks a run's write at the root shares (see runWriteRefused): the record's
		// answer, then the run's opening, then the api object as it stands (#1601).
		if (op === "set" && runWriteRefused(slothlet.api, prop, recordWritable, runOpening)) return false;
		if (op === "set") return runSink({ op: "set", value: stored });
		// The run's record of the change names the module that creates the member, as the registry does outside a run (#1736).
		const creator = typeof prop === "string" ? rootChangeWriter(slothlet) : null;
		const made =
			typeof prop !== "string"
				? null
				: creator === null
					? slothlet.handlers.apiManager.hostWriteOwnerOf([prop])
					: slothlet.handlers.apiManager.writeOwnerOf([prop], creator);
		return runSink({ op: "define", descriptor, created: made?.created ? made.owner : null });
	}
	const apiManager = slothlet.handlers.apiManager;
	// Taken here, so a write a setter or a listener makes at the same member while this one runs is not named its writer.
	const ownedWrite = named ? apiManager.takeOwnedWrite(prop) : null;
	// Whether the change is announced (#1717), decided before it is made: a member's own descriptor before the change says
	// which event it is. Nothing is announced for a framework or build write, or a definition that changes only a
	// member's attributes (Object.seal, Object.freeze, enumerable: false), which places nothing; an assignment through
	// an accessor member runs its setter and replaces nothing, as on a plain object. The descriptor is read only when
	// someone hears the event, and reading it runs no getter.
	// A write module code makes through its `self` is announced whatever builds at that moment (an add, a reload): the
	// api manager names its writer, so it is never taken for the build's own (see ApiManager#takeOwnedWrite).
	const heard = named && (!own || ownedWrite !== null) && heardRootChange(slothlet);
	// What the member holds before the change, for the reload record: reading a descriptor runs no getter.
	const prior = Reflect.getOwnPropertyDescriptor(api, prop);
	// A writable member written the value it holds keeps what stands there, by the host or by module code: nothing is
	// stored and no reload has a write to keep, so the file's new value wins (#2536).
	const rewritten =
		op === "set" && prior !== undefined && prior.writable === true && memberUnchanged(prior, { __proto__: null, value }, true);
	const before = heard ? Reflect.getOwnPropertyDescriptor(api, prop) : null;
	// A definition that creates the member is announced whatever it describes: a generic one ({ enumerable: true }) places
	// the member holding undefined, as on a plain object.
	// A value written over itself (`rewritten`), by the host or by module code, changes nothing, as on a plain object:
	// nothing is announced. An accessor member is never called for this.
	const announce =
		heard &&
		!rewritten &&
		(op === "set"
			? before === undefined || "value" in before
			: before === undefined || "value" in descriptor || "get" in descriptor || "set" in descriptor);
	// 6. The owner. A member module code defines at the top of the api is its own once the definition stands (#1483): a
	// definition through the runtime `self` or a root view lands here, its write checks already run (see
	// `selfChangeTarget`), and records the creating module as its owner the way a top-level assignment through
	// ApiManager#setOwnedProperty does. A definition the root view's reader itself made while no module executes records
	// the reader (see `rootChangeWriter`). An assignment module code makes is recorded by setOwnedProperty, which it goes
	// through. A member the host creates is the root module's, as the members the root module loads are (see
	// ApiManager#hostWriteOwnerOf). Whether the change creates the member is read before it is made (the owner rule
	// reads the member's absence); the record is made once the change stands.
	let placed = null;
	if (writerRead && caller !== null && op === "define") placed = apiManager.writeOwnerOf([prop], caller);
	else if (writerRead && caller === null && slothlet.____buildDepth === 0 && ownedWrite === null)
		placed = apiManager.hostWriteOwnerOf([prop]);
	// 7. The api object, and the root's target where the invariants bind it (a member made non-configurable, every member
	// once the root is closed, and the root function's own `prototype`, which stays fixed with its writable state kept).
	// Both are written before anything records the change.
	let held;
	if (op === "set") {
		if (!rewritten && !Reflect.set(api, prop, stored)) return false;
		// The api holds the key as its own once the write stands, as on a plain object. A set an inherited setter
		// answers (a `__proto__` set on any object, a member's own setter on a prototype) changes what the setter
		// changes and places no member the api holds, so it notes nothing and announces nothing (#1717).
		held = Reflect.getOwnPropertyDescriptor(api, prop);
	} else {
		// A definition naming a half the root's descriptions stood in names the half it stands for: a description
		// given back defines the accessor it stood for, as the same descriptor does in plain JS (#1921).
		descriptor = rootOriginalHalves(slothlet, prop, descriptor);
		if (!Reflect.defineProperty(api, prop, descriptor)) return false;
		held = Reflect.getOwnPropertyDescriptor(api, prop);
		if (fixedPrototype) {
			// A definition the invariants bind the target to (a member made non-configurable) is written as the
			// definition names it: the engine compares what the target holds against it, so the target holds the
			// host's own halves, and the host's redefinition of the member answers like plain JavaScript (#1921).
			const shell = rootShellDescriptor({ __proto__: null, ...held, configurable: false }, slothlet, prop, target);
			const placed = shellHoldingNamed(shell, change.descriptor);
			if (!Reflect.defineProperty(target, prop, placed)) return false;
			mirrorClosedSelfTarget(slothlet, target, prop, placed);
		} else if (!held.configurable || !Reflect.isExtensible(target)) {
			// A definition a full-isolation run with a tree of its own is making is the run tree's: the tree shares the
			// root proxy and its target with the instance, and the member must not be fixed on the instance's target,
			// where it would outlive the run and be the instance's (#2041). The run's views report a member they fixed
			// through their own shells (see `fixOnShell` in run), and the root describes a member of the tree it reads
			// as configurable (see `getOwnPropertyDescriptor`).
			const shell = rootShellDescriptor(held, slothlet, prop, target);
			if (!slothlet._readsRunTree()) {
				const placed = shellHoldingNamed(shell, change.descriptor);
				if (!Reflect.defineProperty(target, prop, placed)) return false;
				mirrorClosedSelfTarget(slothlet, target, prop, placed);
			}
		}
	}
	// 8. The created-member record and the reload record.
	if (placed?.created) apiManager.recordCreated([prop], placed.owner, value);

	// A write that left no member the api holds (a `__proto__` set, answered by the inherited setter) notes no record:
	// there is no member for a reload to keep or a later write to replace (#1717).
	if (held !== undefined) {
		const attributesOnly = prior !== undefined && "value" in prior && "value" in held && memberUnchanged(prior, held, op === "set");
		if (!rewritten) noteRootWrite(slothlet, api, prop, true, attributesOnly);
	}
	// 9. The event, once the change stands: a member written at runtime is announced as one placed by a load is (#1717). A
	// definition is reported by what the member holds after it: its value, or an accessor's getter (its setter when it has
	// none), which is never called, whichever half the definition named.
	// A member a delete left empty is created again by whatever is put there, as on a plain object: a node module code puts
	// back at its own path is announced as a creation, as the host's put-back is.
	if (announce && held !== undefined) {
		const impl = op === "set" ? stored : "value" in held ? held.value : (held.get ?? held.set);
		// The module that wrote the member (null for the host).
		const by = ownedWrite?.writer ?? caller;
		const writerModule = by?.____slothletInternal?.moduleID ?? null;
		emitRootMember(slothlet, before === undefined ? "impl:created" : "impl:changed", prop, impl, writerModule);
	}
	return true;
}

/**
 * Whether a change to a root member would be heard: a subscriber to `impl:created` or `impl:changed`, or the event log.
 * @param {object} slothlet - The instance.
 * @returns {boolean} Whether it would.
 * @private
 */
function heardRootChange(slothlet) {
	const lifecycle = slothlet.handlers?.lifecycle;
	return lifecycle !== undefined && (lifecycle.hears("impl:created") || lifecycle.hears("impl:changed"));
}

/**
 * Delete a member of the api root once the write check passed (see {@link placeRootMember}): from a full-isolation run's
 * own record, or from the api object, the root's target, the created-member record and the reload record together.
 * @param {object} slothlet - The instance.
 * @param {object|Function} target - The root proxy's target.
 * @param {object|Function} api - The api object.
 * @param {string|symbol} prop - The member's key.
 * @returns {boolean} Whether it was deleted.
 * @private
 */
function deleteRootMember(slothlet, target, api, prop) {
	// A full-isolation run's `self` keeps a removal on the root in its own record (see runWrite).
	const runSink = takeRunWrite(slothlet.boundApi, prop);
	if (runSink !== null)
		return runSink({
			op: "delete",
			created: typeof prop === "string" && slothlet.handlers.apiManager.createdOnly([prop]) ? null : undefined
		});
	const held = Objects.hasOwn(api, prop);
	const own = isOwnRootWrite(slothlet);
	// The member the root held, read by descriptor so an accessor's getter never runs on the way out.
	const heldDescriptor = held && !own && typeof prop === "string" ? Reflect.getOwnPropertyDescriptor(api, prop) : undefined;
	if (!Reflect.deleteProperty(api, prop)) return false;
	noteRootWrite(slothlet, api, prop, false);
	// The node a delete by code took off the root is retired as remove() retires it, once the delete has gone through; the
	// build's and the framework's own deletes retire nothing here (see ApiManager#retireDeleted).
	if (heldDescriptor !== undefined && "value" in heldDescriptor) {
		const taken = resolveWrapper(heldDescriptor.value);
		if (taken !== null) slothlet.handlers.apiManager.retireDeleted(taken, prop);
	}
	// A member deleted drops the record of it when it was one module code created (see ApiManager#forgetCreated; #1483),
	// whoever deleted it — a module, a root view's reader, the host — as a delete through a node's own trap does: nothing
	// is left to own, so a module no longer reads what someone else puts where its creation was, and whoever creates the
	// member anew creates it as their own. The build's and the framework's own deletes record nothing.
	if (typeof prop === "string" && !own) slothlet.handlers.apiManager.forgetCreated([prop]);
	// The host's delete leaves the member absent on the ownership stack (#1710): an absent entry (a tombstone) stacks
	// over what the delete retired, so a removal unwinding to it leaves the path absent instead of restoring what it
	// retired, and a re-add or a host write-back stacks above it. The same guards as forgetCreated above keep module
	// deletes (an `own` write records nothing) out; the build's and the framework's own deletes record nothing. A run's
	// own removal kept its record above and never lands here; a delete the host makes through api inside a run is the
	// host's own change to the instance, which is recorded like any other. (A delete at a node below the root records
	// through the node's own deleteProperty trap, which this raw composed tree has none of.)
	if (held && typeof prop === "string" && slothlet.____buildDepth === 0 && !MapMethods.has(FRAMEWORK_WRITES, slothlet.boundApi))
		slothlet.handlers.ownership?.recordHostDelete?.(prop);
	if (prop === util.inspect.custom) {
		// A closed target keeps the hook that decides how it prints: the answer is what deleting from the
		// target gives, never one the target contradicts. preventExtensions leaves the hook configurable,
		// so the delete answers true and the hook goes with it; seal and freeze pin the hook, so the
		// delete is refused — the false a plain object's own pinned member answers, and a strict delete
		// throws the language's own refusal (#1342).
		if (!Reflect.isExtensible(target)) {
			const removed = Reflect.deleteProperty(target, prop);
			if (removed) mirrorClosedSelfTarget(slothlet, target, prop, undefined);
			return removed;
		}
		const ownHook = Reflect.getOwnPropertyDescriptor(target, prop);
		// One the target holds fixed — a hook defined on it with configurable: false, the framework's own
		// among them once the root is closed — refuses the delete, as the plain object does (#1342).
		if (ownHook !== undefined && !ownHook.configurable) return Reflect.deleteProperty(target, prop);
		// The root's display hook `util.inspect` reads stands on the target (see defineRootInspect), so the
		// removal below would take it off with the member. A hook of the framework's own is kept: the root
		// goes on printing through it, as it did while the member was there. A hook code defined over it —
		// the define path plants one only the target holds on the target (see placeRootMember) — is removed, and
		// the framework's hook is planted again, so the root prints as it did before the define (#1342).
		if (ownHook !== undefined && !WeakSetMethods.has(INSPECT_HOOKS, ownHook.value)) Reflect.deleteProperty(target, prop);
		if (ownHook === undefined || !WeakSetMethods.has(INSPECT_HOOKS, ownHook.value)) defineRootInspect(slothlet, target);
		return true;
	}
	if (!held && Reflect.isExtensible(target)) return true;
	const removed = Reflect.deleteProperty(target, prop);
	if (removed) mirrorClosedSelfTarget(slothlet, target, prop, undefined);
	return removed;
}

/**
 * Announce a member of the api root written at runtime (#1717): `impl:created` for a member that was not there,
 * `impl:changed` for one replaced or redefined, with `source: "runtime"`. Public only: the framework's own subscribers
 * (ownership, metadata, routines) are told by the internal stream, which a runtime member does not ride. A subscriber a
 * module subscribed gets its module's view of a node, as for any `impl:*` event.
 * @param {object} slothlet - The instance.
 * @param {string} event - The event.
 * @param {string} prop - The member's key.
 * @param {*} value - The value placed, or an accessor member's getter (or setter).
 * @param {string|null} writerModule - The module whose code made the change, or null for the host.
 * @returns {void}
 * @private
 */
function emitRootMember(slothlet, event, prop, value, writerModule) {
	const lifecycle = slothlet.handlers.lifecycle;
	// A replacement module code makes names the writing module. One the host makes names the owner recorded at the key,
	// as the owner recorded at an add's key is. A member created is the owner's or the writing module's: a member a
	// delete took away is the host's when the host creates it again, and the writing module's when module code does.
	const owner = () => slothlet.handlers.ownership?.getCurrentOwner(prop)?.moduleID ?? null;
	const module = event === "impl:changed" ? (writerModule ?? owner()) : (owner() ?? writerModule);
	const node = resolveWrapper(value) !== null ? value : null;
	// Fire-and-forget: emit() isolates its handlers' errors and never rejects.
	void lifecycle.emit(event, { path: [prop], impl: value, source: "runtime", module, file: null, folder: null }, { impl: node });
}

/**
 * The module a change to an api root member is recorded as made by: the module executing now, or null for the host.
 * Code the live runtime cannot attribute was refused by the write checks before it reached here (see
 * `selfChangeTarget`). A definition a root view let through as its
 * reader's own — the reader passed the view's write check while no module executes (see {@link selfRootView}) — is
 * recorded as that reader, as a set through the view records it (see ApiManager#setOwnedProperty): the view hands
 * the reader down here while its definition runs. A definition made outside any view context finds none: it is the
 * host's, which the root module owns (see ApiManager#hostWriteOwnerOf).
 * @param {object} slothlet - The instance.
 * @returns {object|null} The executing module's wrapper, the root view's defining reader, or null for the host.
 * @private
 *
 * @example
 * const writer = rootChangeWriter(slothlet); // the module executing now, or null
 */
function rootChangeWriter(slothlet) {
	const identity = slothlet.contextManager?.getCallerIdentity?.(slothlet.instanceID);
	const executing = identity && !identity.unresolved ? (identity.currentWrapper ?? null) : null;
	if (executing !== null) return executing;
	return rootViewWriter(slothlet) ?? null;
}

/**
 * The keys of the api root a reader is given, as a node's listing gives its own: what the reader may not read is left
 * out (see {@link isReadRedacted}). A key the root's target holds fixed stays, as the invariants require.
 * @param {object} slothlet - The instance.
 * @param {object|Function} target - The root proxy's target.
 * @param {Array<string|symbol>} keys - The keys the api root holds.
 * @returns {Array<string|symbol>} The keys listed.
 * @internal
 */
function rootListing(slothlet, target, keys) {
	if (!readsGated(slothlet)) return keys;
	const gate = rootGate(slothlet);
	// The reader is the same for every key of one listing, so it is resolved once.
	const host = isHostRead(gate);
	const listed = [];
	for (let ofIndex = 0, ofList = keys; ofIndex < ofList.length; ofIndex++) {
		const key = ofList[ofIndex];
		if (host && !slothlet.handlers.permissionManager.isPrivateTarget(String(key))) {
			listPush(listed, key);
			continue;
		}
		const fixed = Reflect.getOwnPropertyDescriptor(target, key);
		if ((fixed && !fixed.configurable) || !isReadRedacted(gate, key, null, null, true)) listPush(listed, key);
	}
	return listed;
}

/**
 * The changes the host makes to the root through `api` that reach the instance in a run that has a tree of its own.
 * @type {object}
 * @private
 */
const ROOT_HOST_CHANGES = {
	__proto__: null,
	set: true,
	defineProperty: true,
	deleteProperty: true,
	setPrototypeOf: true,
	preventExtensions: true
};

/** The root's own path. @type {Array<string>} @private */
const EMPTY_PATH = Objects.freeze([]);

/**
 * The targets the closed `self` forms take (see {@link rootClosedSelfTarget}), by the root target they copy: one per
 * target, so closing a root already closed hands the same target back.
 * @type {WeakMap<object|Function, object|Function>}
 * @private
 */
const ROOT_CLOSED_TARGETS = new WeakMap();

/**
 * The target a closed `self` holds: the root target's members, each accessor's halves replaced by the descriptions'
 * stand-ins (see {@link rootAccessorHalf}), so the closed form reports the halves every reader is given, and each
 * stand-in decides for the half it stands for by who calls it. One copy per target, taken at the close; the closings
 * the language makes after it — `Object.seal` and `Object.freeze` define every member non-configurable, and a delete
 * on a closed target — are mirrored onto it (see {@link mirrorClosedSelfTarget}) (#827, #1921).
 * @param {object} slothlet - The instance.
 * @param {object|Function} target - The root proxy's target.
 * @returns {object|Function} The closed self's own target.
 * @private
 */
function rootClosedSelfTarget(slothlet, target) {
	let own = WeakMapMethods.get(ROOT_CLOSED_TARGETS, target);
	if (own !== undefined) return own;
	// The copy is a bound function, not a plain `function`: a plain function carries its own `prototype` (writable,
	// non-configurable), a member the root target may not hold — an arrow root's target holds none — and which a close
	// never defines, so the closed form would list it and answer not frozen while the root is. A bound function carries
	// none, and stays callable and constructable: the closed form's apply and construct run the file's own form, so the
	// copy itself is never called or constructed (`this` of a call the language makes on it is not forwarded).
	own = typeof target === "function" ? FunctionMethods.bind(target, null) : { __proto__: null };
	for (let index = 0, keys = Reflect.ownKeys(target); index < keys.length; index++) {
		const key = keys[index];
		const held = Reflect.getOwnPropertyDescriptor(target, key);
		if (held === undefined) continue;
		Reflect.defineProperty(own, key, !("value" in held) && slothlet?.api ? rootStoodInDescriptor(slothlet, key, held) : held);
	}
	// A bound function brings a `name` and a `length` of its own: what the target does not hold, the copy does not either.
	for (let index = 0, keys = Reflect.ownKeys(own); index < keys.length; index++)
		if (Reflect.getOwnPropertyDescriptor(target, keys[index]) === undefined) Reflect.deleteProperty(own, keys[index]);
	// The copy answers as the target does: its prototype, and closed, so the form's keys and closings answer as the
	// root's do.
	Reflect.setPrototypeOf(own, Reflect.getPrototypeOf(target));
	Reflect.preventExtensions(own);
	WeakMapMethods.set(ROOT_CLOSED_TARGETS, target, own);
	return own;
}

/**
 * Write onto the closed `self`'s own target what the root target just took (see {@link rootClosedSelfTarget}): the
 * copy is taken as the root closes, and the closings the language makes after it — `Object.seal` and `Object.freeze`
 * define every member non-configurable only once `preventExtensions` answered, and a delete on a closed target — land
 * on the root target then, where the closed form must follow or its descriptions would report what the root no longer
 * holds (#1921). An accessor's halves are stood in as the copy's are (see {@link rootAccessorHalf}); a data member's
 * shell is taken as the root target holds it.
 * @param {object} slothlet - The instance.
 * @param {object|Function} target - The root proxy's target the copy was taken of.
 * @param {string|symbol} prop - The member.
 * @param {PropertyDescriptor|undefined} shell - What the root target now holds, or `undefined` to take the member away.
 * @returns {void}
 * @private
 */
function mirrorClosedSelfTarget(slothlet, target, prop, shell) {
	const own = WeakMapMethods.get(ROOT_CLOSED_TARGETS, target);
	if (own === undefined) return;
	if (shell === undefined) {
		Reflect.deleteProperty(own, prop);
		return;
	}
	Reflect.defineProperty(own, prop, "value" in shell ? { __proto__: null, ...shell } : rootStoodInDescriptor(slothlet, prop, shell));
}

/**
 * The descriptor of an accessor the api root inherits at `prop`, holding the half `kind` names: the first own
 * descriptor on the chain `from` starts that holds such a half, `undefined` when none does. The walk stops at the
 * language's own prototypes (a function's and `Object.prototype`), whose members no reader's rules name — a member
 * the root inherits from a prototype the host gave it is what this answers for.
 * @param {object|Function|null} from - The prototype the read runs down (the root's own, or the one it was given).
 * @param {string|symbol} prop - The member's key.
 * @param {"get"|"set"} [kind="get"] - The half the descriptor must hold.
 * @returns {PropertyDescriptor|undefined} The accessor's descriptor, or `undefined`.
 * @private
 *
 * @example
 * Object.setPrototypeOf(api, { get x() { return 1; } });
 * inheritedAccessor(Reflect.getPrototypeOf(api), "x"); // the descriptor of `x`
 */
function inheritedAccessor(from, prop, kind = "get") {
	let proto = from;
	while (proto !== null && proto !== Objects.prototype && proto !== Functions.prototype) {
		const described = Objects.getOwnPropertyDescriptor(proto, prop);
		if (described !== undefined && typeof (kind === "get" ? described.get : described.set) === "function") return described;
		proto = Reflect.getPrototypeOf(proto);
	}
	return undefined;
}

/**
 * The one decision on a half of an accessor the api root holds at `prop`, the half `kind` names: who is asking, whether
 * a gate checks that half at all, and what it answers. The getter runs when the read is answered, so the read half is
 * decided before it does (#1484), as a data member's read is decided at its name. The setter stands for a write, held
 * to the very check a write at the member meets (#1921, #1793): the assignment's own check (see
 * {@link assertOwnedWriteAt}) decides it, whatever the member holds now, so a half the host removed is decided like
 * the write it stands for, and a protocol symbol's setter is checked like any write at the root.
 *
 * A call of a half and a description of it ask the same question. A description (`reader` given) only shapes what is
 * handed out, so it decides silently (see PermissionManager#silently) — the event belongs to the call of the half — and
 * the host, and every reader's setter while the permission system is off or disabled, are decided by nothing: the half
 * is described as it is held.
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The member's key.
 * @param {PropertyDescriptor} [described] - The descriptor the half stands for, when the caller holds it (a kept
 *   half answers by it, see {@link rootAccessorHalf}); the api's own descriptor of the member otherwise.
 * @param {"get"|"set"} [kind="get"] - The half the decision is made for.
 * @param {{host: boolean|null, by: object|null}|null} [reader=null] - For a description: whether the reader is the
 *   host, when that is known already (`null` when it is not), and the module it is, when the description resolved it
 *   (see {@link rootDescriber}). `null` for a call of the half.
 * @returns {{allowed: boolean, caller: string|null, error?: SlothletError}|null} `null` when nothing decides the half
 *   for this reader (no gate checks it, the root holds no such half, a protocol symbol's getter, or the reader is one
 *   the half is described to as it is held); the decision otherwise.
 * @private
 */
function rootHalfDecision(slothlet, prop, described, kind = "get", reader = null) {
	const parts = typeof prop === "string" ? [prop] : [];
	// Nothing is decided while the half's own gate is not checking: the reads for a getter, the writes for a setter
	// (the system off or disabled checks neither, and a write-only gate checks a setter while the reads run ungated,
	// #1921).
	if (!(kind === "get" ? readsGated(slothlet) : slothlet.handlers?.apiManager?.writeChecked(parts))) return null;
	if (described === undefined) {
		described = Objects.getOwnPropertyDescriptor(slothlet.api, prop);
		// An accessor the root inherits is decided before its getter runs (#1662), as one it holds is (#1484): the
		// descriptor is read off the chain the read runs down, past the member the root holds itself.
		if (!described) described = inheritedAccessor(Reflect.getPrototypeOf(slothlet.api), prop, kind);
	}
	if (!described || "value" in described) return null;
	// The decision is made when the accessor holds the half it is asked for, a getter or a setter (#1921): a
	// setter-only accessor is decided as any other, so a reader the gate refuses is refused its setter too.
	if (typeof (kind === "get" ? described.get : described.set) !== "function") return null;
	// A protocol symbol's getter is read as plain JS reads it, whatever the rules say: the framework's own protocol
	// members are no module's to gate.
	if (kind === "get" && typeof prop === "symbol" && SetMethods.has(protocolSymbols, prop)) return null;
	const permissions = slothlet.handlers.permissionManager;
	const gate = rootGate(slothlet);
	const decide = () => {
		if (kind === "get") return readGateDecision(gate, String(prop), undefined, null, null, reader?.by ?? null);
		// The setter stands for a write, as the write through the member's path is (#1921): held to the assignment's
		// own check, whose refusals are the description's answer — `PERMISSION_DENIED` for a write rule, and the
		// ownership refusals a module that does not own the root is given (#1793).
		try {
			assertOwnedWriteAt(gate, parts, reader?.by ?? null);
		} catch (error) {
			if (error?.code !== "PERMISSION_DENIED" && error?.code !== "LOOSE_SET_NOT_OWNED" && error?.code !== "LOOSE_SET_UNATTRIBUTED")
				throw error;
			return { allowed: false, caller: null, error };
		}
		return { allowed: true, caller: null };
	};
	if (reader === null) return decide();
	// A built-in write rule keeps checking a framework-named member's write while the system is off; its description
	// is the held one all the same.
	if (kind === "set" && (!permissions.isEnabled() || (reader.host ?? isHostRead(gate)))) return null;
	if (kind === "get" && reader.host === true) return null;
	const decision = permissions.silently(decide);
	// The read's answer names the reader: no caller is the host, allowed or (for a private member) not.
	if (kind === "get" && decision.caller === null && (decision.allowed || isHostRead(gate))) return null;
	return decision;
}

/**
 * Refuse a read of an accessor the api root holds, as {@link enforceRead} refuses a read of a data member: the
 * getter the accessor holds runs when the read is answered, so the refusal comes before it does (#1484). A refusal
 * the write check answered is thrown as it is, so a kept setter is refused with the assignment's own error (#1793).
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The accessor's key.
 * @param {{caller: string|null, error?: SlothletError}} decision - The decision that refuses it.
 * @returns {void}
 * @throws {SlothletError} PERMISSION_DENIED when the reader may not read the member, and the write check's own
 *   refusal for a half that stands for a write.
 * @private
 */
function refuseRootAccessor(slothlet, prop, decision) {
	if (decision.error) throw decision.error;
	const gate = rootGate(slothlet);
	throw new gate.____SlothletError("PERMISSION_DENIED", { caller: decision.caller, target: segmentsOf(String(prop)) });
}

/**
 * Each instance's refusing stand-ins for the halves of its accessors, by the member's key: each half's map holds the
 * stand-in the half was given (one per half, so a member described with one function for both halves is handed two
 * that decide for the half they stand for — see {@link rootAccessorHalf}), and the stand-in set names the stand-ins
 * themselves. The same half of the same member is stood in once per instance, so describing it twice gives the same
 * function, as a node's adopted half is (see `adoptAccessor`).
 * @type {WeakMap<object, Map<string|symbol, {half: {get: WeakMap<Function, Function>, set: WeakMap<Function, Function>}, standIns: WeakSet<Function>, originals: WeakMap<Function, Function>}>>}
 * @private
 */
const ROOT_ACCESSOR_HALVES = new WeakMap();

/**
 * The half a stand-in stands for, when the half a definition names is one the api root's descriptions stood in
 * (see {@link rootAccessorHalf}): a description given back defines the accessor it stood for, as the same
 * descriptor does in plain JS (#1921).
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The accessor's key.
 * @param {Function} half - The half the definition names.
 * @returns {Function|null} The half it stands for, or `null` when it is no stand-in.
 * @private
 */
function rootOriginalHalf(slothlet, prop, half) {
	const halves = WeakMapMethods.get(ROOT_ACCESSOR_HALVES, slothlet);
	if (halves === undefined) return null;
	const made = MapMethods.get(halves, prop);
	if (made === undefined) return null;
	const original = WeakMapMethods.get(made.originals, half);
	return original === undefined ? null : original;
}

/**
 * A definition with each half that is a stand-in named as the half it stands for (see {@link rootOriginalHalf}).
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The accessor's key.
 * @param {PropertyDescriptor} descriptor - The definition.
 * @returns {PropertyDescriptor} The definition, itself where it names no stand-in.
 * @private
 */
function rootOriginalHalves(slothlet, prop, descriptor) {
	const get = typeof descriptor.get === "function" ? rootOriginalHalf(slothlet, prop, descriptor.get) : null;
	const set = typeof descriptor.set === "function" ? rootOriginalHalf(slothlet, prop, descriptor.set) : null;
	if (get === null && set === null) return descriptor;
	const named = { __proto__: null, ...descriptor };
	if (get !== null) named.get = get;
	if (set !== null) named.set = set;
	return named;
}

/**
 * A stand-in for a half of an accessor the api root holds, handed out in the description of a member the reader may
 * not run the half of (#1484): the half runs under its check when it is called, the way a node's adopted half does
 * (see `adoptAccessor`), so a description one reader kept is answered as the reader calling it is, and decides for
 * the half it stands for whatever the member holds now (see {@link rootHalfDecision}). A call the gate refuses runs
 * none of the half it stands for, and one it allows runs the half outside a borrowing run, as the root's own reads
 * do (#936).
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The accessor's key.
 * @param {Function} half - The getter or setter the stand-in stands for.
 * @param {"get"|"set"} kind - Which half the stand-in stands for, so the decision is made on the half it holds.
 * @returns {Function} The stand-in.
 * @private
 */
function rootAccessorHalf(slothlet, prop, half, kind = "get") {
	let halves = WeakMapMethods.get(ROOT_ACCESSOR_HALVES, slothlet);
	if (halves === undefined) WeakMapMethods.set(ROOT_ACCESSOR_HALVES, slothlet, (halves = new Map()));
	let made = MapMethods.get(halves, prop);
	if (made === undefined)
		MapMethods.set(
			halves,
			prop,
			(made = { half: { get: new WeakMap(), set: new WeakMap() }, standIns: new WeakSet(), originals: new WeakMap() })
		);
	// A half a description already stood in stands as it is: describing it again wraps no wrapper.
	if (WeakSetMethods.has(made.standIns, half)) return half;
	let standIn = WeakMapMethods.get(made.half[kind], half);
	if (standIn !== undefined) return standIn;
	standIn = function () {
		const decision = rootHalfDecision(slothlet, prop, { [kind]: half }, kind);
		if (decision?.allowed === false) refuseRootAccessor(slothlet, prop, decision);
		return slothlet._borrowers !== 0 ? treeBorrow.outside(Reflect.apply, half, this, arguments) : Reflect.apply(half, this, arguments);
	};
	WeakMapMethods.set(made.half[kind], half, standIn);
	WeakSetMethods.add(made.standIns, standIn);
	WeakMapMethods.set(made.originals, standIn, half);
	return standIn;
}

/**
 * The `set` a root accessor's description hands out, by the decision the setter's own call makes (see
 * {@link rootHalfDecision}): `undefined` where nothing decides it for the reader; a stand-in that re-checks the write
 * on every call (see {@link rootAccessorHalf}) for a reader the write is allowed; and for a reader it is refused
 * `null` — no setter — where the language lets the description drop the half, or the stand-in, which refuses at its
 * call, where it does not (a member the invariants bind, see {@link rootReaderDescriptor}).
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The accessor's key.
 * @param {Function} setter - The setter as the api holds it.
 * @param {boolean} pinned - Whether the member is one the invariants bind the surface to, whose description may
 *   report no other halves (see {@link rootReaderDescriptor}).
 * @param {boolean|null} [host=null] - Whether the reader is the host, when that is known already.
 * @param {object|null} [by=null] - The module the description is made for, when resolved (see {@link rootDescriber}).
 * @returns {Function|null|undefined} The setter to describe, `null` for none, `undefined` to describe it as held.
 * @private
 */
function rootSetterHand(slothlet, prop, setter, pinned, host = null, by = null) {
	const decision = rootHalfDecision(slothlet, prop, { set: setter }, "set", { host, by });
	if (decision === null) return undefined;
	return !decision.allowed && !pinned ? null : rootAccessorHalf(slothlet, prop, setter, "set");
}

/**
 * The description of an accessor the api root holds, as a reader is handed it: the getter by the read it answers
 * (a refusing stand-in to a reader the read refuses, the getter itself to one it allows), and the setter by the
 * write check the assignment to the member runs (see {@link rootSetterHand}) — none to a reader the check refuses
 * where the language lets the description drop the half, a stand-in that decides at its call where it does not.
 * Both are asked of {@link rootHalfDecision}. The host, and every reader while the permission system is off, is handed
 * the accessor as it is held, so the host keeps its own halves (`get` and `set` as it named them).
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The accessor's key.
 * @param {PropertyDescriptor} descriptor - The descriptor the surface holds (the api's own, or the one the
 *   invariants bind a target to).
 * @param {boolean} pinned - Whether the member is one the invariants bind a surface to: the description may report
 *   no other halves then, so a refused half is stood in rather than dropped. `self` answers a member it reports
 *   fixed (a closed root's, or a run view's shell's) with it, and a configurable accessor of an open root without.
 * @param {boolean} [describeSet=true] - Whether the setter is decided for the reader.
 * @param {boolean|null} [host=null] - Whether the reader is the host, when the description already decided it.
 * @param {object|null} [by] - The module the description is made for (see {@link rootDescriber}); resolved here when
 *   the caller has not.
 * @returns {PropertyDescriptor} The description.
 * @private
 */
function rootReaderDescriptor(slothlet, prop, descriptor, pinned, describeSet = true, host = null, by = undefined) {
	if (!slothlet?.api || "value" in descriptor) return descriptor;
	if (by === undefined) by = rootDescriber(slothlet);
	if (by !== null) host = false;
	const read = rootHalfDecision(slothlet, prop, descriptor, "get", { host, by });
	const standIn = { __proto__: null, ...descriptor };
	let changed = false;
	if (read?.allowed === false) {
		standIn.get = rootAccessorHalf(slothlet, prop, descriptor.get, "get");
		changed = true;
	}
	if (describeSet && typeof descriptor.set === "function") {
		// A read decision names a module: the setter's need not ask who reads again.
		const handed = rootSetterHand(slothlet, prop, descriptor.set, pinned, read === null ? host : false, by);
		if (handed !== undefined) {
			standIn.set = handed === null ? undefined : handed;
			changed = true;
		}
	}
	return changed ? standIn : descriptor;
}

/**
 * An accessor the api root holds with each half it holds stood in (see {@link rootAccessorHalf}): the one form a
 * surface that has to hold the member fixed for a module holds it in — the closed `self`'s target, a run view's shell
 * and the target of the `api` a module is handed — so every one reports the same halves, each deciding by who calls it.
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The accessor's key.
 * @param {PropertyDescriptor} descriptor - The accessor as it is held.
 * @returns {PropertyDescriptor} The description, stood in.
 * @private
 */
function rootStoodInDescriptor(slothlet, prop, descriptor) {
	const standIn = { __proto__: null, ...descriptor };
	if (typeof descriptor.get === "function") standIn.get = rootAccessorHalf(slothlet, prop, descriptor.get, "get");
	if (typeof descriptor.set === "function") standIn.set = rootAccessorHalf(slothlet, prop, descriptor.set, "set");
	return standIn;
}

/**
 * Read a member of the api root's own object. A getter the root holds is code of its own, not the reading view's trap, so while
 * a run borrows nodes it runs outside the trap: a node it writes through answers as any node a reference captured earlier
 * does (#936).
 * @param {object} slothlet - The instance.
 * @param {string|symbol} prop - The member.
 * @returns {*} What it reads.
 * @private
 */
function rootRead(slothlet, prop) {
	// An accessor the root holds runs its getter when the read is answered: a reader the gate refuses the member is
	// refused before the getter runs (#1484), as at a node the getter runs no time. Taken first, before the borrow
	// escape below hands a read outside the trap, so a run borrowing nodes is refused the member like any reader.
	const decision = rootHalfDecision(slothlet, prop);
	if (decision?.allowed === false) refuseRootAccessor(slothlet, prop, decision);
	if (slothlet._borrowers !== 0) {
		const described = Reflect.getOwnPropertyDescriptor(slothlet.api, prop);
		if (described !== undefined && typeof described.get === "function") return treeBorrow.outside(Reflect.get, slothlet.api, prop);
	}
	return slothlet.api[prop];
}

/**
 * The api root's proxy handler, each change the host makes to the root through `api` in a run that has a tree of its own
 * (see `hostOnInstance` in the run layer) made on the instance's root and on the run's tree's root alike (see `hostChange`
 * in the run layer): `api` is the instance's api in a run, so the change reaches the instance, and the host reads and
 * calls what it changed in the run's tree as well. Reads and calls answer from the run's tree. The framework's own
 * namespace (`api.slothlet`) is the run's, so the host's `api.slothlet.api.add()` and the like act for the run. A
 * built-in data object the run's tree holds at the root is read as a front over the run's copy (see `hostFront`).
 * @param {object} slothlet - The instance.
 * @param {function(): boolean} inRunTree - Whether the root reads a tree a run has of its own.
 * @param {object} handler - The root's handler.
 * @returns {object} The handler the root's proxy is built on.
 * @internal
 */
function hostRootTraps(slothlet, inRunTree, handler) {
	const gate = rootGate(slothlet);
	const traps = { __proto__: null };
	for (let index = 0, keys = Reflect.ownKeys(handler); index < keys.length; index++) {
		const name = keys[index];
		const trap = handler[name];
		// The host reads a built-in a run's own tree holds at the root as a front over the run's copy (see `hostFront` in
		// the run layer).
		if (name === "get") {
			traps[name] = function slothlet_rootGet(a, b, c) {
				const value = FunctionMethods.call(trap, handler, a, b, c);
				if (!slothlet.api) return value;
				// The host reads a key a run borrows (#936) as the run's view of it, as `self` reads it.
				if (slothlet._borrowers !== 0 && typeof b === "string") {
					const viewed = treeBorrow.startHost(slothlet, b);
					if (viewed !== undefined) return viewed;
				}
				const fronted = hostFront(slothlet, inRunTree(), "", b, value);
				if (fronted === value) return value;
				// A member the target holds fixed read-only is read as the target holds it (proxy invariant).
				const fixed = Reflect.getOwnPropertyDescriptor(a, b);
				return fixed && "value" in fixed && !fixed.configurable && !fixed.writable ? value : fronted;
			};
			continue;
		}
		if (ROOT_HOST_CHANGES[name] !== true) {
			traps[name] = trap;
			continue;
		}
		traps[name] = function slothlet_rootTrap(a, b, c, d) {
			if (
				slothlet.api &&
				inRunTree() &&
				(typeof b !== "string" || !SetMethods.has(SELF_FRAMEWORK_ROOTS, b)) &&
				hostOnInstance(slothlet, gate)
			) {
				const change = () => FunctionMethods.call(trap, handler, a, b, c, d);
				// The root is one proxy over both trees: the change is made through its own trap on each.
				return hostChange(slothlet, true, change, change, EMPTY_PATH, name, c, b);
			}
			// The host's change on the instance's root while a run is open: code it runs acts on the instance as the change
			// does (#1271).
			const done = anyRunOpen()
				? asHostInstanceChange(slothlet, gate, () => FunctionMethods.call(trap, handler, a, b, c, d))
				: FunctionMethods.call(trap, handler, a, b, c, d);
			// A change to the instance's root made in a run that has no tree of its own yet is kept for the tree the run
			// gets later, which is copied as of the run's start (see `noteInstanceChange` in the run layer, #1129).
			if (done && slothlet.api && anyRunOpen() && !inRunTree() && (typeof b !== "string" || !SetMethods.has(SELF_FRAMEWORK_ROOTS, b)))
				noteInstanceChange(slothlet, EMPTY_PATH, name, b, c);
			return done;
		};
	}
	return traps;
}

/**
 * Build an instance's api root: the Proxy `api` is, over a target of its own (a bound function for a callable root, a
 * plain object otherwise), whose traps read and change the instance's current api under the rules a node's do. Called
 * once per instance, on its first load: the root keeps its identity across reloads.
 *
 * Also gives the instance what a run's view of the root and the framework's own changes to it use: `____rootPrototypes`
 * (the prototype the root holds and reports) and `____rootBarrier` (save the root's members before a change while a run
 * is open).
 * @param {object} slothlet - The instance.
 * @param {WeakMap<object, {given: boolean, prototype: (object|null)}>} records - The instance's record of a function
 *   root's prototype, per api the root reads.
 * @param {function(): object} instanceApi - The instance's own api (not a run's tree).
 * @param {function((object|Function)): void} closeSelf - Close the instance's `self` as the root target closes, handed
 *   the target of its own to hold (see {@link rootClosedSelfTarget}): the closed form's target is what its own
 *   invariants are checked against, so it holds the accessor halves the descriptions stand in, not the host's own.
 * @returns {Function|object} The root proxy.
 * @internal
 */
function rootProxy(slothlet, records, instanceApi, closeSelf) {
	// Determine proxy target type based on slothlet.api (like UnifiedWrapper does)
	const isCallable = typeof slothlet.api === "function" || (slothlet.api && typeof slothlet.api.default === "function");
	// A bound function for a callable root, as an api node's own target is: callable and constructible, with no
	// `prototype` of its own, so the traps report the root's function as it is (an async function, an arrow, a
	// bound function or a method has none) without breaking an invariant of the target's.
	const proxyTarget = isCallable ? FunctionMethods.bind(function () {}) : {};
	// A function root's prototype, on a record of the root's own as a function node's is on its node's: the root
	// file's function's until the root is given one (`Object.setPrototypeOf(api, …)`), which the record then holds,
	// so the function is never changed through the root. A load that gives the root a value starts it again.
	// The record is the instance's api's, also in a run that has a tree of its own: the host's `api` is the instance's
	// api in a run, so a prototype it gives the root there reaches the instance.
	const ownApi = () => instanceApi() ?? slothlet.api;
	const rootRecord = () => {
		const api = ownApi();
		let record = WeakMapMethods.get(records, api);
		if (record === undefined) {
			record = { given: false, prototype: null };
			WeakMapMethods.set(records, api, record);
		}
		return record;
	};
	// The root's record, its prototype brought up to date: the root file's function's until the root is given one.
	const rootRecordNow = () => {
		const rootPrototype = rootRecord();
		if (!rootPrototype.given) rootPrototype.prototype = Reflect.getPrototypeOf(ownApi());
		return rootPrototype;
	};
	const rootPrototypeNow = () => rootRecordNow().prototype;
	// Whether the root reads a tree a run has of its own: the root's target is shared with the instance.
	const inRunTree = () => slothlet.api !== instanceApi();
	// A run that started before a change to the root reads the root as it was (see helpers/run-snapshot): the root's
	// members are saved before every change to it, once per window, while a run is open.
	const rootBarrier = () => {
		if (!anyRunOpen() || !slothlet.api) return;
		if (!inRunTree()) beforeChange(domainOf(slothlet), slothlet.api, rootCapture);
		// The root of a run's own tree is saved for the runs opened in that run (see Slothlet#_runTreeSnapshot).
		else beforeChange(slothlet._runTreeSnapshot(slothlet._treeEpoch), slothlet.api, rootCapture);
	};
	// The root's members as they are, inheriting from the prototype the root has (a function root's is on its record).
	const rootCapture = (api) => {
		return shallowCopy(api, isCallable ? rootPrototypeNow() : Reflect.getPrototypeOf(api));
	};
	// A change the host makes to the root itself in a run that has a tree of its own reaches the instance's root: the
	// instance's root is saved first for the runs open on it, as outside the run.
	const instanceRootBarrier = () => {
		if (anyRunOpen() && inRunTree() && ownApi()) beforeChange(domainOf(slothlet), ownApi(), rootCapture);
	};
	// Whether a member is read from a prototype the function root was given: one the root does not hold itself.
	const rootInherits = (prop) => {
		if (!isCallable) return false;
		return rootRecordNow().given && !Objects.hasOwn(slothlet.api, prop);
	};
	// The prototype the root has now, as the root itself holds it: an object root's is its api's.
	const rootHeld = () => (isCallable ? rootPrototypeNow() : Reflect.getPrototypeOf(slothlet.api));
	// Whether the root has a prototype it was given (an object root starts with `Object.prototype`).
	const rootGiven = () => (isCallable ? rootRecordNow().given : Reflect.getPrototypeOf(slothlet.api) !== Objects.prototype);
	// The views module code is handed of a prototype the root was given, kept for as long as the root has it, and
	// the prototype as whoever reads the root now is handed it: the host the object, a module its own view.
	const rootViews = { prototypeViews: null };
	const rootReported = (target) => {
		if (!slothlet.api || !Reflect.isExtensible(target)) return Reflect.getPrototypeOf(target);
		return rootGiven() ? rootPrototypeFor(slothlet, rootViews, rootHeld()) : rootHeld();
	};
	// A run's view of the root reads the prototype the root had when the run started (see makeRunSelf): the one the root
	// has now, as the root holds it, and a prototype as whoever reads the root is handed it.
	slothlet.____rootPrototypes = {
		held: () => (slothlet.api ? rootHeld() : null),
		reported: (held) =>
			held === null ||
			held === Objects.prototype ||
			held === Functions.prototype ||
			(isCallable && held === Reflect.getPrototypeOf(slothlet.api))
				? held
				: rootPrototypeFor(slothlet, rootViews, held)
	};
	// The framework's own changes to the root object (an add() or remove() placing or dropping a member on it, not
	// through the proxy) save it the same way first (see ApiManager#beforeRootChange).
	slothlet.____rootBarrier = rootBarrier;
	// The one path a change to a root member takes (see placeRootMember), which ApiManager#placeRootMember calls.
	slothlet.____rootPlacement = (prop, change) => placeRootMember(slothlet, proxyTarget, rootBarrier, prop, change);
	// Node inspects a Proxy's target: the target shows the root as a node's shows the node.
	defineRootInspect(slothlet, proxyTarget);

	return registerRoot(
		enrollFront(
			proxyTarget,
			hostRootTraps(slothlet, inRunTree, {
				// A member is read as a node reads its own: the same gate, at the member's name (see unified-wrapper.mjs).
				// A member the target holds fixed is read as the target holds it (proxy invariant).
				get: (target, prop) => {
					if (!slothlet.api) return undefined;
					const fixed = Reflect.getOwnPropertyDescriptor(target, prop);
					if (fixed && !fixed.configurable) return rootFixedMember(slothlet, prop, fixed, false);
					// A key only the target holds (its inspect hook, which `util.inspect` reads through the proxy when the root
					// is the target of another proxy) is the target's.
					if (fixed && typeof prop === "symbol" && !(prop in slothlet.api)) return fixed.value;
					// The root's `__proto__` is the prototype it reports, as an object's or a function's is.
					if (prop === "__proto__" && !Objects.hasOwn(slothlet.api, prop)) {
						const from = rootHeld();
						return from === null ? undefined : Reflect.get(from, prop, slothlet.boundApi);
					}
					// A member a function root inherits from a prototype it was given is read from there, on the root, and
					// one an object root inherits from one through its api: either under the rules a member of the root is.
					if (rootInherits(prop)) {
						const from = rootRecord().prototype;
						if (from === null) return rootMemberRead(slothlet, prop, undefined);
						// The accessor the member inherits runs its getter when the read is answered, so the reader's rules
						// are checked before it does (#1662), as an accessor the root holds itself is (#1484). The decision
						// reads the chain the getter runs down, `from`'s.
						const decision = rootHalfDecision(slothlet, prop, inheritedAccessor(from, prop), "get");
						if (decision?.allowed === false) refuseRootAccessor(slothlet, prop, decision);
						return rootInheritedRead(slothlet, rootViews, from, prop, Reflect.get(from, prop, slothlet.boundApi));
					}
					if (!isCallable && rootGiven() && !Objects.hasOwn(slothlet.api, prop)) {
						const from = rootHeld();
						if (from !== null) return rootInheritedRead(slothlet, rootViews, from, prop, rootRead(slothlet, prop));
					}
					return rootMemberRead(slothlet, prop, rootRead(slothlet, prop));
				},
				// A change to the root is a change to the api, held to the rules the same change at a node is held to.
				set: (target, prop, value) => slothlet.handlers.apiManager.placeRootMember(prop, { op: "set", value }),
				has: (target, prop) => {
					if (!slothlet.api) return false;
					if (rootInherits(prop)) {
						const from = rootRecord().prototype;
						if (from !== null && Reflect.has(from, prop)) return true;
					} else if (prop in slothlet.api) return true;
					const fixed = Reflect.getOwnPropertyDescriptor(target, prop);
					return fixed !== undefined && (!fixed.configurable || !Reflect.isExtensible(target));
				},
				// The root lists what a node lists of its own: a member the reader may not read is left out. A closed root
				// lists what it holds, to every reader (proxy invariant).
				ownKeys: (target) => {
					if (!slothlet.api) return [];
					if (!Reflect.isExtensible(target)) return Reflect.ownKeys(target);
					return withFixedKeys(target, rootListing(slothlet, target, Reflect.ownKeys(slothlet.api)));
				},
				defineProperty: (target, prop, descriptor) => slothlet.handlers.apiManager.placeRootMember(prop, { op: "define", descriptor }),
				deleteProperty: (target, prop) => slothlet.handlers.apiManager.placeRootMember(prop, { op: "delete" }),
				// A call of the root's function is checked as a call of a function node is.
				apply: (target, thisArg, args) => {
					if (!slothlet.api) return undefined;
					rootCallCheck(slothlet, args);
					return rootCall(slothlet, thisArg, args);
				},
				construct: (target, args) => {
					if (!slothlet.api) return {};
					rootCallCheck(slothlet, args);
					return rootCall(slothlet, undefined, args, true);
				},
				// The root's function's own prototype (an async function's `AsyncFunction.prototype`), as its api node reports it,
				// or the one the root was given.
				getPrototypeOf: (target) => rootReported(target),
				// A prototype set on an object root is set on the api, whose members inherit from it, and on its target, which
				// reports it. A function root takes it on its own record, and its function keeps the one it has.
				setPrototypeOf: (target, proto) => {
					if (!slothlet.api) return Reflect.setPrototypeOf(target, proto);
					// A member read off the root's prototype can be one a front's path answers by (see `pathPlace` in run):
					// its cache answers by it.
					slothlet._bumpFrontEpoch();
					assertRootChange(slothlet, null);
					rootBarrier();
					instanceRootBarrier();
					if (!Reflect.isExtensible(target)) return Reflect.getPrototypeOf(target) === proto;
					proto = behindGivenView(unwrapSelfView(proto));
					if (isCallable) {
						rootPrototypeNow();
						const rootPrototype = rootRecord();
						rootPrototype.given = proto !== Reflect.getPrototypeOf(ownApi());
						rootPrototype.prototype = proto;
						return true;
					}
					// In a run that has a tree of its own the instance's api takes it as well as the run's tree's, which reads it.
					if (inRunTree() && !Reflect.setPrototypeOf(ownApi(), proto)) return false;
					return Reflect.setPrototypeOf(slothlet.api, proto) && Reflect.setPrototypeOf(target, proto);
				},
				// Closing the root closes the api (see rootClose).
				preventExtensions: (target) => {
					if (!slothlet.api) return Reflect.preventExtensions(target);
					// In a run that has a tree of its own, closing `api` closes the instance's root, as outside the run: the target
					// is the instance's.
					rootBarrier();
					instanceRootBarrier();
					const api = ownApi();
					const held = isCallable ? rootPrototypeNow() : Reflect.getPrototypeOf(api);
					const closed = rootClose(
						slothlet,
						target,
						isCallable,
						rootGiven() ? rootPrototypeFor(slothlet, rootViews, held, true) : held,
						api
					);
					// A module's `self` is closed as the root it stands for is (#827). The closed form takes a target of its
					// own, holding the accessor halves the descriptions stand in (see {@link rootClosedSelfTarget}): the
					// form's target is what its own invariants are checked against, so it may not share the root's, which
					// holds the host's own halves.
					if (closed) closeSelf(rootClosedSelfTarget(slothlet, target));
					return closed;
				},
				getOwnPropertyDescriptor: (target, prop) => {
					if (slothlet.api) fixRootPrototype(slothlet, target, prop);
					const fixed = Reflect.getOwnPropertyDescriptor(target, prop);
					if (fixed && !fixed.configurable) return rootFixedMember(slothlet, prop, fixed, true);
					if (slothlet.api && prop in slothlet.api) {
						const desc = Objects.getOwnPropertyDescriptor(slothlet.api, prop);
						const described = desc ? rootMemberDescriptor(slothlet, prop, desc) : undefined;
						if (described) return { __proto__: null, ...described, configurable: true };
					}
					// A closed root reports every member it holds (proxy invariant): one the reader may not read is described
					// with its value withheld (#825). An accessor the member is runs its getter when the read answers it, so
					// a reader the gate refuses it is refused before the getter runs (#1484).
					if (fixed && !Reflect.isExtensible(target)) {
						if (rootWithheld(slothlet, prop)) return { __proto__: null, ...fixed, value: undefined };
						const decision = rootHalfDecision(slothlet, prop);
						if (decision?.allowed === false) refuseRootAccessor(slothlet, prop, decision);
						rootMemberRead(slothlet, prop, slothlet.api?.[prop]);
						return fixed;
					}
					return undefined;
				}
			}),
			// A brand call on the root runs on the root's value, which is the api slothlet composed (an object or a function),
			// never a built-in data object: it gets the language's refusal. Enrolled so the fronts that stand for the root
			// (`self`'s root view, the runtime's `self`) forward to it.
			() => objectRoute({ raw: () => slothlet.api, barrier: rootBarrier })
		)
	);
}

/** Whether {@link RootLayer} has built its class: it builds one, for the wrapper's chain. @type {boolean} */
let built = false;

/**
 * Build this layer of the wrapper class over `Base`, once (see `unified-wrapper.mjs`).
 * @param {Function} Base - The class below this layer.
 * @returns {Function} The layer's class.
 * @internal
 */
export function RootLayer(Base) {
	if (built) throw ownBindingsRefusal("lib/handlers/unified-wrapper/root", import.meta.url);
	built = true;
	return Base.layer(
		class Root extends Base {
			static {
				Base.define("root", {
					behindPinnedCode,
					pinsAsCode,
					gate: rootGate,
					fileOf: rootFileOf,
					noteRootFile,
					stoodInDescriptor: rootStoodInDescriptor,
					defineInspect: defineRootInspect,
					proxy: rootProxy,
					readerDescriptor: rootReaderDescriptor,
					originalHalves: rootOriginalHalves,
					treeWrites,
					keepTreeWrites,
					noteRootRuntimeDelete
				});
				Base.linkLayer(this, (methods, registered) => {
					realClass = registered;
					UnifiedWrapper = registered;
					INTRINSICS = methods.values.INTRINSICS;
					inspectLabel = methods.inspect.label;
					inspectSafe = methods.inspect.safe;
					inspectStable = methods.inspect.stable;
					textAnswer = methods.inspect.textAnswer;
					inspectForm = methods.inspect.form;
					isCodeMemberWithheld = methods.is.codeMemberWithheld;
					isHeldPrimitive = methods.is.heldPrimitive;
					isHostRead = methods.is.hostRead;
					isClassInstance = methods.is.classInstance;
					isReadRedacted = methods.is.readRedacted;
					isRootFunctionAnswer = methods.is.rootFunctionAnswer;
					isTerminalData = methods.is.terminalData;
					isUnchangingDefinition = methods.is.unchangingDefinition;
					memberUnchanged = methods.traps.memberUnchanged;
					makerInstanceID = methods.nodes.makerInstanceID;
					prototypeForReader = methods.prototype.forReader;
					enforcePermission = methods.rules.enforcePermission;
					enforceLoadClosedRead = methods.rules.enforceLoadClosedRead;
					FRAMEWORK_VIEW_TARGETS = methods.rules.FRAMEWORK_VIEW_TARGETS;
					FRAMEWORK_WRITES = methods.rules.FRAMEWORK_WRITES;
					ROOT_PROXIES = methods.rules.ROOT_PROXIES;
					assertRootChange = methods.rules.assertRootChange;
					assertOwnedWriteAt = methods.rules.assertOwnedWriteAt;
					enforceCodeMember = methods.rules.enforceCodeMember;
					enforceRead = methods.rules.enforceRead;
					memberHoldsCode = methods.rules.memberHoldsCode;
					pinnedCodeMember = methods.rules.pinnedCodeMember;
					refuseFixedObjectDefinition = methods.rules.refuseFixedObjectDefinition;
					refuseFixedAccessorDefinition = methods.rules.refuseFixedAccessorDefinition;
					takeRunWrite = methods.run.takeRunWrite;
					pendingRunWriteRecord = methods.run.pendingRunWriteRecord;
					pendingRunOpeningDescriptor = methods.run.pendingRunOpeningDescriptor;
					runWriteRefused = methods.run.runWriteRefused;
					hostOnInstance = methods.run.hostOnInstance;
					hostChange = methods.run.hostChange;
					hostFront = methods.run.hostFront;
					asHostInstanceChange = methods.run.asHostInstanceChange;
					noteInstanceChange = methods.run.noteInstanceChange;
					GIVEN_VIEWS = methods.views.GIVEN_VIEWS;
					protocolSymbols = methods.views.protocolSymbols;
					readGateDecision = methods.read.gateDecision;
					readGatingOn = methods.membrane.readGatingOn;
					hasOwn = methods.has.own;
					HOST_READER = methods.views.HOST_READER;
					PINNED_CODE_MEMBERS = methods.views.PINNED_CODE_MEMBERS;
					selfModuleReader = methods.self.moduleReader;
					selfRootView = methods.self.rootView;
					rootViewWriter = methods.self.rootViewWriter;
					unwrapSelfView = methods.views.unwrapSelfView;
					unwrapStoredView = methods.views.unwrapStoredView;
					behindLayers = methods.views.behindLayers;
					SELF_FRAMEWORK_ROOTS = methods.views.SELF_FRAMEWORK_ROOTS;
					givenAsIs = methods.given.asIs;
					givenMember = methods.given.member;
					givenViewOn = methods.given.viewOn;
					SEALED_SHELL_READER = methods.membrane.SEALED_SHELL_READER;
					searchBudget = methods.membrane.searchBudget;
					searchDepth = methods.membrane.searchDepth;
					registerLeafFile = methods.uw.registerLeafFile;
					resolveWrapper = methods.uw.resolveWrapper;
					trustedRootOwn = methods.uw.trustedRootOwn;
					behindGivenView = methods.membrane.behindGivenView;
					registerInspectHook = methods.values.registerInspectHook;
					INSPECT_HOOKS = methods.values.INSPECT_HOOKS;
					isWrapper = methods.brand.isWrapper;
				});
			}

			/**
			 * @param {object} slothlet - The instance the wrapper belongs to.
			 */
			constructor(slothlet) {
				if (new.target !== realClass) throw ownBindingsRefusal("lib/handlers/unified-wrapper/root", import.meta.url);
				super(slothlet);
			}

			/**
			 * The value a node answers in its place (see {@link holdsValue}).
			 * @param {object} wrapper - The node's wrapper.
			 * @returns {*} The value.
			 * @private
			 */
			___heldValue() {
				if (!isWrapper(this)) throw ownBindingsRefusal("lib/handlers/unified-wrapper/root", import.meta.url);
				const wrapper = this;
				const internal = wrapper.____slothletInternal;
				return isHeldPrimitive(internal.impl) ? internal.impl : internal.nullish.value;
			}
		}
	);
}
