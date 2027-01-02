/**
 * Whether a name an object does not hold itself is one it inherits from the language's own prototypes, not from one
 * placed between them.
 * @param {object|Function} target - The object.
 * @param {string} prop - The name.
 * @returns {boolean} True when the nearest holder of `prop` is one of the language's own prototypes.
 */
export function inheritsBuiltin(target: object | Function, prop: string): boolean;
/**
 * Whether `descriptor` is the `name` or `length` the language gives every function: a string or number value, not
 * writable and not enumerable. A `name` getter, or an enumerable one the module assigned, is the module's own.
 * @param {PropertyKey} prop - The member's key.
 * @param {PropertyDescriptor|undefined} descriptor - The function's own descriptor for it.
 * @returns {boolean} True when the language gave it.
 *
 * @example
 * isLanguageNameDescriptor("length", Reflect.getOwnPropertyDescriptor(function add(a, b) {}, "length")); // true
 */
export function isLanguageNameDescriptor(prop: PropertyKey, descriptor: PropertyDescriptor | undefined): boolean;
/**
 * The form `util.inspect` gives a function (`[Function: name]`, `[class Name]`, `[AsyncFunction: name]`, …), made
 * without running any of it: its source is read by the language's own `toString`, and its name only from a data
 * descriptor of a function that is not a Proxy.
 * @param {Function} fn - The function.
 * @returns {string} Its form.
 */
export function codeLabel(fn: Function): string;
/**
 * A function's own `name` when it is a data property holding a string, read by its descriptor so no getter runs.
 * @param {Function} fn - A function that is not a Proxy.
 * @returns {string} The name, empty when there is none.
 */
export function dataName(fn: Function): string;
//# sourceMappingURL=builtin-forms.d.mts.map