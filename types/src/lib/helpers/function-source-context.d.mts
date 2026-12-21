/**
 * Whether a function is a `toString` wrapper this copy of slothlet installed over the language's own `toString`: told
 * by identity. It runs none of a module's code, and the handlers treat it as the engine's own `toString`, which it
 * stands in for. A wrapper of this copy's born over anything else (another copy's wrapper, a host's replacement) is
 * not one: it is judged as code.
 * @param {*} fn - A function.
 * @returns {boolean} True for this copy's wrapper over the language's `toString`.
 * @internal
 * @example
 * isFunctionSourcePatch(Function.prototype.toString); // true while an instance is up
 */
export function isFunctionSourcePatch(fn: any): boolean;
/**
 * Whether a function is a `toString` wrapper this copy of slothlet installed, wherever it was born. For diagnostics
 * and tests: nothing is decided from it.
 * @param {*} fn - A function.
 * @returns {boolean} True for this copy's wrapper.
 * @internal
 * @example
 * isFunctionSourcePatched(Function.prototype.toString); // true while an instance with the patch is up
 */
export function isFunctionSourcePatched(fn: any): boolean;
/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
/** @type {typeof setFunctionSourceReader} */
declare const guarded_setFunctionSourceReader: typeof setFunctionSourceReader;
/** @type {typeof enableFunctionSourcePatching} */
declare const guarded_enableFunctionSourcePatching: typeof enableFunctionSourcePatching;
/** @type {typeof disableFunctionSourcePatching} */
declare const guarded_disableFunctionSourcePatching: typeof disableFunctionSourcePatching;
/**
 * Set how the function behind one of slothlet's stand-ins is told.
 * @param {function(*): (Function|undefined)} behind - Answers the function a value stands for, or `undefined` for a
 *   value that is no stand-in of slothlet's for a function.
 * @returns {void}
 * @internal
 * @example
 * setFunctionSourceReader((value) => (isNode(value) ? functionBehind(value) : undefined));
 */
declare function setFunctionSourceReader(behind: (arg0: any) => (Function | undefined)): void;
/**
 * Wrap `Function.prototype.toString` so it answers the source of the function an api node stands for. Idempotent.
 * @returns {void}
 * @internal
 * @example
 * enableFunctionSourcePatching();
 */
declare function enableFunctionSourcePatching(): void;
/**
 * Remove this copy's wrapper, putting back what it wrapped where it is still the one installed. Idempotent.
 * @returns {void}
 * @internal
 * @example
 * disableFunctionSourcePatching();
 */
declare function disableFunctionSourcePatching(): void;
export { guarded_setFunctionSourceReader as setFunctionSourceReader, guarded_enableFunctionSourcePatching as enableFunctionSourcePatching, guarded_disableFunctionSourcePatching as disableFunctionSourcePatching };
//# sourceMappingURL=function-source-context.d.mts.map