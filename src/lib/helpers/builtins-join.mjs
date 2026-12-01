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
 * @fileoverview The registry `intrinsics.mjs` joined (`builtinsRegistry`), as the rest of slothlet asks of it: `front`
 * (make a Proxy enrolled with a record), `engineOf` (the language's function behind a registry wrapper),
 * `registryFile` (the file whose frames are framework frames in every copy) and `ACCESS` (this copy's access classes).
 *
 * @description
 * `intrinsics.mjs` joins the registry, with this copy's family table (`src/lib/patches/builtins/index.mjs`), before it
 * captures anything; this file adds no join of its own. When there is no registry this copy can use, `front` makes a
 * plain Proxy and `engineOf` answers every function as itself, which is what slothlet did before the registry.
 *
 * @module @cldmv/slothlet/helpers/builtins-join
 * @internal
 */

import { accessClasses } from "#helpers/builtins-registry";
import { builtinsRegistry, NativeProxy } from "#helpers/intrinsics";
import FAMILIES from "#patches/builtins/index";

/**
 * The registry this copy joined, or null when it runs with no brand coverage.
 * @type {object|null}
 * @internal
 */
export const BUILTINS = builtinsRegistry;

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
export const front = BUILTINS === null ? (target, handler) => new NativeProxy(target, handler) : BUILTINS.front;
