/**
 * Builds final API with built-in methods attached
 * @class ApiBuilder
 * @extends ComponentBase
 * @package
 *
 * @description
 * Class-based builder for final API construction with built-in namespace attachment.
 * Extends ComponentBase for common Slothlet property access.
 *
 * @example
 * const builder = new ApiBuilder(slothlet);
 * const api = await builder.buildFinalAPI(userApi);
 */
export class ApiBuilder extends ComponentBase {
    static slothletProperty: string;
    /**
     * Create an ApiBuilder instance.
     * @param {object} slothlet - Slothlet class instance.
     * @package
     *
     * @description
     * Creates ApiBuilder with ComponentBase support for config, debug, instanceID access.
     */
    constructor(slothlet: object);
    /**
     * Build final API with built-in methods attached
     * @param {Object} userApi - User API object from mode builder
     * @returns {Promise<Object>} Final API with built-ins attached
     * @public
     */
    public buildFinalAPI(userApi: Object): Promise<Object>;
    /**
     * @param {object} userApi - User API object (for diagnostics).
     * @returns {Promise<object>} Slothlet namespace object.
     * @private
     *
     * @description
     * Builds the slothlet namespace with version metadata, API controls, and lifecycle
     * helpers for the current instance.
     *
     * @example
     * const namespace = await this.createSlothletNamespace(api);
     */
    private createSlothletNamespace;
    /**
     * Create root-level shutdown function (convenience)
     * @returns {Function} Shutdown function that dynamically calls user hooks
     * @private
     */
    private createShutdownFunction;
    /**
     * Create root-level run function (per-request context isolation)
     * @returns {Function} Run function that executes callbacks with isolated context
     * @private
     */
    private createRunFunction;
    /**
     * Create root-level scope function (structured per-request context with options)
     * @param {boolean} [forRun=false] - Whether it serves `run()` / `run.self()`, whose own call was already decided:
     *   `scope({ self: true })` called as itself is decided under the rules on `slothlet.context.run.self` as well.
     * @returns {Function} Scope function that executes functions with isolated context
     * @private
     */
    private createScopeFunction;
    /**
     * Create root-level destroy function (permanent destruction)
     * @param {Object} api - Full API object
     * @returns {Function} Destroy function that dynamically calls user hooks
     * @private
     */
    private createDestroyFunction;
    /**
     * Attach built-in methods to user API
     * @param {Object} userApi - User API object
     * @param {Object} builtins - Built-in methods to attach
     * @private
     */
    private attachBuiltins;
}
/**
 * i18n translation helpers exposed on every Slothlet namespace.
 */
export type I18nNamespace = {
    /**
     * - Initialise the i18n system with options (the language is detected when none is given).
     */
    init: Function;
    /**
     * - `get()` returns the current locale; `set(lang)` switches it, returning a promise only where the load is asynchronous (a browser), so `await language.set(x)` works everywhere.
     */
    language: {
        get: Function;
        set: Function;
    };
    /**
     * - Translate an error code with optional params.
     */
    translate: Function;
    /**
     * - Alias for translate.
     */
    t: Function;
};
import { ComponentBase } from "#factories/component-base";
//# sourceMappingURL=api_builder.d.mts.map