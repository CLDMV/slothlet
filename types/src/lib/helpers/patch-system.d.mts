/**
 * This file's internal bindings, for the files of slothlet's own that use them: each of those files takes them once, as
 * it loads, and anyone else is refused (see `ownBindingsRefusal` in `helpers/instance-imports`).
 * @param {string} consumer - The file asking: its path in slothlet's code folder, without its extension.
 * @returns {object} The bindings.
 * @internal
 */
export function internals(consumer: string): object;
/** @type {typeof createPatchManager} */
declare const guarded_createPatchManager: typeof createPatchManager;
/** @type {typeof patchStatus} */
declare const guarded_patchStatus: typeof patchStatus;
/**
 * A manager of its own over given declarations, sharing nothing with this copy's.
 * @param {ReadonlyArray<object>} list - Declarations made by `definePatch`.
 * @returns {Readonly<{hold: Function, release: Function, retain: Function, status: Function}>} The manager.
 * @internal
 * @example
 * const manager = createPatchManager([declaration]);
 * manager.hold("a", { runtime: "async", instance: null });
 */
declare function createPatchManager(list: ReadonlyArray<object>): Readonly<{
    hold: Function;
    release: Function;
    retain: Function;
    status: Function;
}>;
/**
 * Each of this copy's patches, as it stands now.
 * @returns {Readonly<Record<string, Readonly<{installed: boolean, holders: number, lingering: boolean}>>>} By name.
 * @internal
 * @example
 * patchStatus()["event-target"].installed; // true while an instance is up
 */
declare function patchStatus(): Readonly<Record<string, Readonly<{
    installed: boolean;
    holders: number;
    lingering: boolean;
}>>>;
export { guarded_createPatchManager as createPatchManager, guarded_patchStatus as patchStatus };
//# sourceMappingURL=patch-system.d.mts.map