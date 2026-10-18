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
     * The function a shim passes each export of `leaf` through, for one importer.
     * @param {string} leaf - Forward-slash path of the leaf's file.
     * @param {string} importer - Forward-slash path of the importing file.
     * @returns {(exportPath: string[], value: *) => *} Returns the gated value (the value itself when it is data).
     * @public
     *
     * @example
     * const g = gate.gateFor("/app/api/db/query.mjs", "/app/api/report/build.mjs");
     * const query = g(["query"], realQuery);
     */
    public gateFor(leaf: string, importer: string): (exportPath: string[], value: any) => any;
    /**
     * Refuse an import of a leaf whose shim could not be built.
     * @param {string} leaf - The leaf's file.
     * @param {string} importer - The importing file.
     * @param {*} error - Why evaluating the leaf failed.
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