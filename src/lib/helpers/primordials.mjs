/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /src/lib/helpers/primordials.mjs
 *	@Date: 2026-10-18T02:10:01-07:00 (1792314601)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T02:27:16-07:00 (1792315636)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Built-ins captured once, when slothlet loads, for code that must not trust the live globals (#626).
 * @module @cldmv/slothlet/helpers/primordials
 * @internal
 *
 * @description
 * The leaf-import gate and the loader hooks that decide what a module of an instance is served run while the
 * instance's own modules run too, and a module can replace any global — `Reflect.get`, `Function.prototype.call`,
 * `String.prototype.startsWith`, a `Map`'s methods — to observe or redirect what slothlet does with it. Those
 * paths call the copies captured here instead: plain functions, the prototype methods uncurried (`this` passed
 * as the first argument), taken before any module of an instance has run.
 */

const { bind, call } = Function.prototype;

/**
 * Turn a prototype method into a plain function taking its `this` first.
 * @type {(fn: Function) => Function}
 * @private
 */
const uncurryThis = bind.bind(call);

export const ReflectApply = Reflect.apply;
export const ReflectConstruct = Reflect.construct;
export const ReflectGet = Reflect.get;
export const ReflectGetOwnPropertyDescriptor = Reflect.getOwnPropertyDescriptor;
export const ReflectOwnKeys = Reflect.ownKeys;
export const ReflectHas = Reflect.has;
export const ReflectSet = Reflect.set;
export const ReflectDefineProperty = Reflect.defineProperty;
export const ReflectDeleteProperty = Reflect.deleteProperty;
export const ReflectGetPrototypeOf = Reflect.getPrototypeOf;
export const ReflectIsExtensible = Reflect.isExtensible;

export const ObjectHasOwn = Object.hasOwn;
export const ObjectKeys = Object.keys;
export const ObjectFreeze = Object.freeze;
export const ObjectDefineProperty = Object.defineProperty;
export const ObjectCreate = Object.create;
export const ArrayIsArray = Array.isArray;
export const ProxyConstructor = Proxy;
export const SafeWeakMap = WeakMap;
export const SafeWeakSet = WeakSet;
export const SafeMap = Map;
export const SafeSet = Set;
export const SafeURLSearchParams = URLSearchParams;
export const SafeURL = URL;
export const SafePromise = Promise;
export const JSONStringify = JSON.stringify;
export const decodeURIComponentSafe = decodeURIComponent;
export const encodeURIComponentSafe = encodeURIComponent;
export const StringConstructor = String;

export const FunctionPrototypeBind = uncurryThis(Function.prototype.bind);
export const FunctionPrototypeToString = uncurryThis(Function.prototype.toString);
export const FunctionPrototypeSymbolHasInstance = uncurryThis(Function.prototype[Symbol.hasInstance]);
export const SymbolPrototypeToString = uncurryThis(Symbol.prototype.toString);

export const WeakMapPrototypeGet = uncurryThis(WeakMap.prototype.get);
export const WeakMapPrototypeSet = uncurryThis(WeakMap.prototype.set);
export const WeakMapPrototypeHas = uncurryThis(WeakMap.prototype.has);
export const WeakSetPrototypeAdd = uncurryThis(WeakSet.prototype.add);
export const WeakSetPrototypeHas = uncurryThis(WeakSet.prototype.has);
export const MapPrototypeGet = uncurryThis(Map.prototype.get);
export const MapPrototypeSet = uncurryThis(Map.prototype.set);
export const MapPrototypeHas = uncurryThis(Map.prototype.has);
export const MapPrototypeDelete = uncurryThis(Map.prototype.delete);
export const MapPrototypeForEach = uncurryThis(Map.prototype.forEach);
export const MapPrototypeGetSize = uncurryThis(Object.getOwnPropertyDescriptor(Map.prototype, "size").get);
export const SetPrototypeAdd = uncurryThis(Set.prototype.add);
export const SetPrototypeHas = uncurryThis(Set.prototype.has);
export const SetPrototypeForEach = uncurryThis(Set.prototype.forEach);
export const SetPrototypeDelete = uncurryThis(Set.prototype.delete);
export const SetPrototypeGetSize = uncurryThis(Object.getOwnPropertyDescriptor(Set.prototype, "size").get);

export const ArrayPrototypePush = uncurryThis(Array.prototype.push);
export const ArrayPrototypeSlice = uncurryThis(Array.prototype.slice);
export const ArrayPrototypeJoin = uncurryThis(Array.prototype.join);
export const ArrayPrototypeIndexOf = uncurryThis(Array.prototype.indexOf);

export const StringPrototypeStartsWith = uncurryThis(String.prototype.startsWith);
export const StringPrototypeEndsWith = uncurryThis(String.prototype.endsWith);
export const StringPrototypeSlice = uncurryThis(String.prototype.slice);
export const StringPrototypeIndexOf = uncurryThis(String.prototype.indexOf);
export const StringPrototypeLastIndexOf = uncurryThis(String.prototype.lastIndexOf);
export const StringPrototypeIncludes = uncurryThis(String.prototype.includes);
export const StringPrototypeReplace = uncurryThis(String.prototype.replace);
export const StringPrototypeReplaceAll = uncurryThis(String.prototype.replaceAll);
export const StringPrototypeSearch = uncurryThis(String.prototype.search);
export const StringPrototypeSplit = uncurryThis(String.prototype.split);
export const RegExpPrototypeTest = uncurryThis(RegExp.prototype.test);

export const URLSearchParamsPrototypeGet = uncurryThis(URLSearchParams.prototype.get);
export const URLSearchParamsPrototypeHas = uncurryThis(URLSearchParams.prototype.has);
export const URLSearchParamsPrototypeSet = uncurryThis(URLSearchParams.prototype.set);
export const URLSearchParamsPrototypeDelete = uncurryThis(URLSearchParams.prototype.delete);
export const URLSearchParamsPrototypeToString = uncurryThis(URLSearchParams.prototype.toString);
export const URLPrototypeGetHref = uncurryThis(Object.getOwnPropertyDescriptor(URL.prototype, "href").get);

export const PromisePrototypeThen = uncurryThis(Promise.prototype.then);

/**
 * Whether a value is a native promise, by its internal slot rather than anything the value or its prototype says.
 * @type {(value: *) => boolean}
 */
export const isPromise = globalThis.process?.getBuiltinModule?.("node:util")?.types?.isPromise ?? ((value) => value instanceof SafePromise);
