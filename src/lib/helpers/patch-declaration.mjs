/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/patch-declaration.mjs
 *	@Date: 2026-11-30T21:13:47-08:00 (1796102027)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T14:44:20-08:00 (1798670660)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The declaration every file under `src/lib/patches/` exports: what a process-wide patch is, when it is
 * held, which built-in members it replaces, and the functions that put it on and take it off.
 * @module @cldmv/slothlet/helpers/patch-declaration
 * @internal
 *
 * @description
 * `definePatch` checks every field, refuses a field it does not know, and hands back a frozen declaration. The functions
 * it was given stay in a closure map here, read only by the patch manager (`helpers/patch-system`) through
 * {@link internals}; the declaration itself carries stand-ins that answer the host and slothlet's own files only (see
 * `guardInternal` in `helpers/instance-imports`). So module code that imports a patch file holds a description it
 * cannot run, and nothing it builds itself is ever installed: the manager only takes declarations made here.
 *
 * This file imports no declaration and no index, so a declaration file can import it while the manager is still
 * loading the index.
 */

import { Arrays, Numbers, Objects, RegExpMethods, String, TypeError, WeakMap, WeakMapMethods } from "#helpers/intrinsics";
import { guardInternal, isOwnTopLevelOf, ownBindingsRefusal } from "#helpers/instance-imports";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * The fields a declaration may have, each with whether it is required.
 * @type {Readonly<Record<string, boolean>>}
 * @private
 */
const FIELDS = Objects.freeze({
	__proto__: null,
	name: true,
	order: true,
	runtimes: true,
	hosts: true,
	keys: true,
	install: true,
	uninstall: true,
	pending: false,
	release: false,
	hold: false,
	drop: false
});

/**
 * The function fields, in the order they are kept.
 * @type {ReadonlyArray<string>}
 * @private
 */
const FUNCTION_FIELDS = Objects.freeze(["install", "uninstall", "pending", "release", "hold", "drop"]);

/**
 * What `runtimes` and `hosts` may be.
 * @type {Readonly<{runtimes: ReadonlyArray<string>, hosts: ReadonlyArray<string>}>}
 * @private
 */
const CHOICES = Objects.freeze({
	runtimes: Objects.freeze(["every", "live", "async"]),
	hosts: Objects.freeze(["every", "node", "browser"])
});

/**
 * Each declaration made here, to the functions it was given (frozen, null-prototype).
 * @type {WeakMap<object, object>}
 * @private
 */
const RAW = new WeakMap();

/**
 * Whether a list holds a value.
 * @param {ReadonlyArray<string>} list - The list.
 * @param {*} value - The value.
 * @returns {boolean} True when it does.
 * @private
 */
function listHas(list, value) {
	for (let index = 0; index < list.length; index++) if (list[index] === value) return true;
	return false;
}

/**
 * A refusal of a declaration.
 * @param {string} name - The declaration's name, or what stands for it.
 * @param {string} reason - What is wrong.
 * @returns {TypeError} The error.
 * @private
 */
function refusal(name, reason) {
	return new TypeError(`slothlet patch declaration "${name}": ${reason}`);
}

/**
 * Copy and check `keys`: an array of `[host, key]` string pairs.
 * @param {string} name - The declaration's name.
 * @param {*} keys - The field.
 * @returns {ReadonlyArray<ReadonlyArray<string>>} A frozen copy.
 * @private
 */
function copyKeys(name, keys) {
	if (!Arrays.isArray(keys)) throw refusal(name, "keys must be an array of [host, key] pairs");
	const copy = [];
	for (let index = 0; index < keys.length; index++) {
		const pair = keys[index];
		if (!Arrays.isArray(pair) || pair.length !== 2 || typeof pair[0] !== "string" || typeof pair[1] !== "string")
			throw refusal(name, `keys[${index}] must be a [host, key] pair of strings`);
		copy[copy.length] = Objects.freeze([pair[0], pair[1]]);
	}
	return Objects.freeze(copy);
}

/**
 * Declare a patch. Every field is read once, here; the object given is not kept.
 * @param {object} fields - The declaration.
 * @param {string} fields.name - Its name, kebab-case, the same as its file's name.
 * @param {number} fields.order - Install order, low first; uninstall runs in reverse.
 * @param {"every"|"live"|"async"} fields.runtimes - Which instances hold it, by context runtime.
 * @param {"every"|"node"|"browser"} fields.hosts - Where it is held at all.
 * @param {ReadonlyArray<[string, string]>} fields.keys - Every built-in member it replaces, as `[host, key]`.
 * @param {function(object): void} fields.install - Puts it on; handed a frozen `{ settled }`.
 * @param {function(object): void} fields.uninstall - Takes it off; handed the same.
 * @param {function(): number} [fields.pending] - How many things handed out under it only it can still undo.
 * @param {function(): void} [fields.release] - Final cleanup once it is fully off.
 * @param {function(string, ?object): void} [fields.hold] - Registers one holder (the instance, or null for a token).
 * @param {function(string): void} [fields.drop] - Undoes {@link hold} for one holder.
 * @returns {Readonly<object>} The declaration.
 * @throws {TypeError} When a field is missing, unknown or of the wrong kind.
 * @internal
 * @example
 * export default definePatch({ name: "event-target", order: 120, runtimes: "every", hosts: "every", keys: [], install, uninstall });
 */
function definePatch(fields) {
	if (typeof fields !== "object" || fields === null) throw refusal(String(fields), "a declaration must be an object");
	const given = Objects.keys(fields);
	for (let index = 0; index < given.length; index++) {
		if (!Objects.hasOwn(FIELDS, given[index])) throw refusal(String(fields.name), `unknown field "${given[index]}"`);
	}
	const name = fields.name;
	if (typeof name !== "string" || RegExpMethods.exec(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, name) === null)
		throw refusal(String(name), "name must be a kebab-case string");
	const order = fields.order;
	if (typeof order !== "number" || !Numbers.isInteger(order)) throw refusal(name, "order must be an integer");
	if (!listHas(CHOICES.runtimes, fields.runtimes)) throw refusal(name, 'runtimes must be "every", "live" or "async"');
	if (!listHas(CHOICES.hosts, fields.hosts)) throw refusal(name, 'hosts must be "every", "node" or "browser"');
	const keys = copyKeys(name, fields.keys);
	const raw = { __proto__: null };
	const declaration = { name, order, runtimes: fields.runtimes, hosts: fields.hosts, keys };
	for (let index = 0; index < FUNCTION_FIELDS.length; index++) {
		const field = FUNCTION_FIELDS[index];
		const value = fields[field];
		if (value === undefined && !FIELDS[field]) continue;
		if (typeof value !== "function") throw refusal(name, `${field} must be a function`);
		raw[field] = value;
		declaration[field] = guardInternal(value, `patch ${name}.${field}`, import.meta.url);
	}
	Objects.freeze(raw);
	Objects.freeze(declaration);
	WeakMapMethods.set(RAW, declaration, raw);
	return declaration;
}

/**
 * The functions a declaration made by {@link definePatch} was given.
 * @param {*} declaration - The declaration.
 * @returns {Readonly<object>|undefined} Them, or undefined for anything not made here.
 * @private
 */
function rawOf(declaration) {
	if (typeof declaration !== "object" || declaration === null) return undefined;
	return WeakMapMethods.get(RAW, declaration);
}

/**
 * The files that take this file's bindings (see {@link internals}): the patch manager, and the declaration files under
 * `src/lib/patches/`.
 * @type {ReadonlyArray<string>}
 * @private
 */
const CONSUMERS = Objects.freeze([
	"lib/helpers/patch-system",
	"lib/patches/async-callback-serving",
	"lib/patches/async-resource",
	"lib/patches/builtins",
	"lib/patches/clone",
	"lib/patches/code-capabilities",
	"lib/patches/handled-promises",
	"lib/patches/event-emitter",
	"lib/patches/event-handler-attributes",
	"lib/patches/event-target",
	"lib/patches/function-source",
	"lib/patches/node-callbacks",
	"lib/patches/observers",
	"lib/patches/promise",
	"lib/patches/promise-hooks",
	"lib/patches/scheduler"
]);

/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`). The patch manager
 * takes {@link rawOf}; each declaration file takes {@link definePatch} itself rather than the exported stand-in, whose
 * use is placed by the code further out on the stack: a declaration file runs as its copy of slothlet loads, and when
 * that load is awaited through promises another copy's instance has patched, nothing further out is on the stack.
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer) {
	if (!mayTakeInternals(consumer, CONSUMERS)) throw ownBindingsRefusal("lib/helpers/patch-declaration", import.meta.url);
	if (consumer === "lib/helpers/patch-system") return { rawOf };
	return { definePatch };
}

/**
 * The files of slothlet's own that took this file's bindings (see {@link internals}). A `var` with no initializer, so a
 * file can take them before this file's top level has run, and that run does not reset what was taken.
 * @type {object|undefined}
 * @private
 */
var internalsTaken;

/**
 * Whether a file may take this file's bindings: it is one of those listed, and has not taken them yet.
 * @param {string} consumer - The file asking.
 * @param {string[]} consumers - The files that take them.
 * @returns {boolean} True, once, for each file listed.
 * @private
 */
function mayTakeInternals(consumer, consumers) {
	if (internalsTaken === undefined) internalsTaken = { __proto__: null };
	let listed = false;
	for (let i = 0; i < consumers.length; i++) if (consumers[i] === consumer) listed = true;
	if (!listed || typeof consumer !== "string") return false;
	if (internalsTaken[consumer] === true) return isOwnTopLevelOf(consumer);
	internalsTaken[consumer] = true;
	return true;
}

// The export below answers slothlet's own files and the host only (see `guardInternal` in `helpers/instance-imports`).
/** @type {typeof definePatch} */
const guarded_definePatch = guardInternal(definePatch, "definePatch", import.meta.url);
export { guarded_definePatch as definePatch };
