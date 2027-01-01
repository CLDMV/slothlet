/**
 * Install the wrappers on the hook registration entry points: `v8.promiseHooks`' `onInit`, `onBefore`, `onAfter`,
 * `onSettled` and `createHook`, and `node:async_hooks`' `createHook`. Every entry point is restored at
 * {@link disableHookGuardPatching}.
 * @returns {void}
 * @internal
 */
export function enableHookGuardPatching(): void;
/**
 * Restore every entry point {@link enableHookGuardPatching} wrapped, last first.
 * @returns {void}
 * @internal
 */
export function disableHookGuardPatching(): void;
/**
 * This file's own internals, handed to the files the {@link https://github.com/CLDMV/slothlet/issues/1784|#1784}
 * patch loads it from and refused to anyone else (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer The patch-file key the caller was loaded with, or a helper file's own `#helpers/…` key.
 * @returns {{enableHookGuardPatching: Function, disableHookGuardPatching: Function}}
 * @internal
 */
export function internals(consumer: string): {
    enableHookGuardPatching: Function;
    disableHookGuardPatching: Function;
};
//# sourceMappingURL=hook-context.d.mts.map