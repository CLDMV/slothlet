/**
 * Builds and runs the gate behind a leaf's shim.
 * @class LeafImportGate
 * @extends ComponentBase
 * @package
 */
export class LeafImportGate extends ComponentBase {
    static slothletProperty: string;
    /**
     * Create the gate for one instance.
     * @param {object} slothlet - Slothlet class instance.
     * @package
     */
    constructor(slothlet: object);
    /**
     * The function a shim passes each export of `leaf` through, for one importer. It carries `track(fill)`, which
     * registers the shim's refill function.
     * @param {string} leaf - Real path of the leaf's file.
     * @param {string} importer - Real path of the importing file.
     * @returns {((exportPath: string[], value: *) => *) & {track: (fill: Function) => void}} The gate.
     * @public
     *
     * @example
     * const g = gate.gateFor("/app/api/db/query.mjs", "/app/api/report/build.mjs");
     * const query = g(["query"], realQuery);
     */
    public gateFor(leaf: string, importer: string): ((exportPath: string[], value: any) => any) & {
        track: (fill: Function) => void;
    };
    /**
     * Refill the shims of the leaf a completed api call ran in (#626): the unified wrapper reports each call it
     * completes, so an `export let` the leaf assigns during a call the host made through the api is seen by its
     * importers too. Free when no shim of any leaf exists.
     * @param {string|null} filePath - The file of the wrapper that was called.
     * @param {*} result - What the call returned.
     * @returns {*} The result, unchanged.
     * @public
     *
     * @example
     * return gate.afterCall(wrapper.____slothletInternal.filePath, result);
     */
    public afterCall(filePath: string | null, result: any): any;
    /**
     * The real path of the file of the module whose call of this instance is running now, or null: decides which
     * instance — and which file — an import with no instance tag of its own answers as (code with no module of its
     * own, a `require()` that names none).
     * @returns {string|null} The file, or null when no module call of the instance runs.
     * @public
     *
     * @example
     * gate.callerFile(); // null from the host
     */
    public callerFile(): string | null;
    /**
     * Refuse an import of a leaf whose shim could not be built.
     * @param {string} leaf - The leaf's file.
     * @param {string} importer - The importing file.
     * @param {*} error - Why building it failed.
     * @returns {never}
     * @throws {SlothletError} LEAF_IMPORT_UNLOADABLE.
     * @public
     *
     * @example
     * gate.refuse("/app/api/a.mjs", "/app/api/b.mjs", error);
     */
    public refuse(leaf: string, importer: string, error: any): never;
    /**
     * Drop what the gate cached for the instance (on shutdown and full reload).
     * @returns {void}
     * @public
     *
     * @example
     * slothlet.handlers.leafImports.reset();
     */
    public reset(): void;
    #private;
}
import { ComponentBase } from "#factories/component-base";
//# sourceMappingURL=leaf-imports.d.mts.map