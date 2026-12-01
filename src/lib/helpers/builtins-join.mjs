/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/builtins-join.mjs
 *	@Date: 2026-11-30T22:22:00-08:00 (1796106120)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:29:58-08:00 (1796106598)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview This copy's place in the process-wide brand-patch registry (`#helpers/builtins-registry`): the registry
 * it joined, or none, and the three things the rest of slothlet asks of it: `front` (make a Proxy enrolled with a
 * record), `engineOf` (the language's function behind a registry wrapper) and `registryFile` (the file whose frames are
 * framework frames in every copy).
 *
 * @description
 * The copy joins with its family table (`src/lib/patches/builtins/index.mjs`). Until that table exists the copy has no
 * families, and a registry made from no families must never be published: the first copy's registry is the realm's for
 * the life of the process, so every later copy would take one that wraps nothing. With no families this copy only
 * takes a registry another copy already published; with none there, `front` makes a plain Proxy and `engineOf` answers
 * every function as itself, which is what slothlet did before the registry.
 *
 * This file imports only the registry file (which imports nothing), so `intrinsics.mjs` can import it on its first line.
 *
 * @module @cldmv/slothlet/helpers/builtins-join
 * @internal
 */

import { accessClasses, findBuiltinsRegistry, joinBuiltinsRegistry } from "#helpers/builtins-registry";

/**
 * The family table this copy creates the registry from. Empty until the family files land; then the family index.
 * @type {Array<*>}
 * @private
 */
const FAMILIES = [];

/**
 * The `Proxy` constructor as it is when this file loads, for fronts made with no registry.
 * @type {ProxyConstructor}
 * @private
 */
const PlainProxy = globalThis.Proxy;

/**
 * The registry this copy joined, or null when it runs with no brand coverage.
 * @type {object|null}
 * @internal
 */
export const BUILTINS = FAMILIES.length > 0 ? joinBuiltinsRegistry(FAMILIES) : findBuiltinsRegistry();

/**
 * The URL of the registry's file (the creator's), whose frames are framework frames; null with no registry.
 * @type {string|null}
 * @internal
 */
export const registryFile = BUILTINS === null ? null : BUILTINS.file;

/**
 * What a record answers for a key it doesn't serve; a fresh sentinel nothing else returns when there is no registry.
 * @type {object}
 * @internal
 */
export const UNHANDLED = BUILTINS === null ? { __proto__: null } : BUILTINS.UNHANDLED;

/**
 * Each canonical key this copy's family files list, with its access class (`"read"`, `"write"`, `"classifier"`,
 * `"arg0-read"`, `"arg0-write"`): a frozen null-prototype object. A key the registry's creator wraps that this copy
 * doesn't list is declined by this copy's records.
 * @type {Readonly<Record<string, string>>}
 * @internal
 */
export const ACCESS = accessClasses(FAMILIES);

/**
 * The language's function behind a registry wrapper (a method, getter or constructor); anything else as it is.
 * @type {function(*): *}
 * @internal
 *
 * @example
 * WeakSetMethods.has(INTRINSICS, engineOf(fn));
 */
export const engineOf = BUILTINS === null ? (fn) => fn : BUILTINS.engineOf;

/**
 * Make `new Proxy(target, handler)`, enrolled with `record` when this copy has a registry.
 * @type {function(object, object, object): object}
 * @internal
 */
export const front = BUILTINS === null ? (target, handler) => new PlainProxy(target, handler) : BUILTINS.front;
