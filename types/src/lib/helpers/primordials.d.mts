export const ReflectApply: typeof Reflect.apply;
export const ReflectConstruct: typeof Reflect.construct;
export const ReflectGet: typeof Reflect.get;
export const ReflectGetOwnPropertyDescriptor: typeof Reflect.getOwnPropertyDescriptor;
export const ReflectOwnKeys: typeof Reflect.ownKeys;
export const ReflectHas: typeof Reflect.has;
export const ReflectSet: typeof Reflect.set;
export const ReflectDefineProperty: typeof Reflect.defineProperty;
export const ReflectDeleteProperty: typeof Reflect.deleteProperty;
export const ReflectGetPrototypeOf: typeof Reflect.getPrototypeOf;
export const ReflectIsExtensible: typeof Reflect.isExtensible;
export const ObjectHasOwn: (o: object, v: PropertyKey) => boolean;
export const ObjectKeys: {
    (o: object): string[];
    (o: {}): string[];
};
export const ObjectFreeze: {
    <T extends Function>(f: T): T;
    <T extends {
        [idx: string]: U | null | undefined | object;
    }, U extends string | bigint | number | boolean | symbol>(o: T): Readonly<T>;
    <T>(o: T): Readonly<T>;
};
export const ObjectDefineProperty: <T>(o: T, p: PropertyKey, attributes: PropertyDescriptor & ThisType<any>) => T;
export const ObjectCreate: {
    (o: object | null): any;
    (o: object | null, properties: PropertyDescriptorMap & ThisType<any>): any;
};
export const ArrayIsArray: (arg: any) => arg is any[];
export const ProxyConstructor: ProxyConstructor;
export const SafeWeakMap: WeakMapConstructor;
export const SafeWeakSet: WeakSetConstructor;
export const SafeMap: MapConstructor;
export const SafeSet: SetConstructor;
export const SafeURLSearchParams: {
    new (init?: string[][] | Record<string, string> | string | URLSearchParams): URLSearchParams;
    prototype: URLSearchParams;
};
export const SafeURL: {
    new (url: string | URL, base?: string | URL): URL;
    prototype: URL;
    canParse(url: string | URL, base?: string | URL): boolean;
    createObjectURL(obj: Blob | MediaSource): string;
    parse(url: string | URL, base?: string | URL): URL | null;
    revokeObjectURL(url: string): void;
};
export const SafePromise: PromiseConstructor;
export const JSONStringify: {
    (value: any, replacer?: (this: any, key: string, value: any) => any, space?: string | number): string;
    (value: any, replacer?: (number | string)[] | null, space?: string | number): string;
};
export const decodeURIComponentSafe: typeof decodeURIComponent;
export const encodeURIComponentSafe: typeof encodeURIComponent;
export const StringConstructor: StringConstructor;
export const FunctionPrototypeBind: Function;
export const FunctionPrototypeToString: Function;
export const FunctionPrototypeSymbolHasInstance: Function;
export const SymbolPrototypeToString: Function;
export const WeakMapPrototypeGet: Function;
export const WeakMapPrototypeSet: Function;
export const WeakMapPrototypeHas: Function;
export const WeakSetPrototypeAdd: Function;
export const WeakSetPrototypeHas: Function;
export const MapPrototypeGet: Function;
export const MapPrototypeSet: Function;
export const MapPrototypeHas: Function;
export const MapPrototypeDelete: Function;
export const MapPrototypeForEach: Function;
export const MapPrototypeGetSize: Function;
export const SetPrototypeAdd: Function;
export const SetPrototypeHas: Function;
export const SetPrototypeForEach: Function;
export const SetPrototypeDelete: Function;
export const SetPrototypeGetSize: Function;
export const ArrayPrototypePush: Function;
export const ArrayPrototypeSlice: Function;
export const ArrayPrototypeJoin: Function;
export const ArrayPrototypeIndexOf: Function;
export const StringPrototypeStartsWith: Function;
export const StringPrototypeEndsWith: Function;
export const StringPrototypeSlice: Function;
export const StringPrototypeIndexOf: Function;
export const StringPrototypeLastIndexOf: Function;
export const StringPrototypeIncludes: Function;
export const StringPrototypeReplace: Function;
export const StringPrototypeReplaceAll: Function;
export const StringPrototypeSearch: Function;
export const StringPrototypeSplit: Function;
export const RegExpPrototypeExec: Function;
export function RegExpPrototypeTest(re: RegExp, input: string): boolean;
export const URLSearchParamsPrototypeGet: Function;
export const URLSearchParamsPrototypeHas: Function;
export const URLSearchParamsPrototypeSet: Function;
export const URLSearchParamsPrototypeDelete: Function;
export const URLSearchParamsPrototypeToString: Function;
export const URLPrototypeGetHref: Function;
export const PromisePrototypeThen: Function;
export function isIntrinsicFunction(fn: any): boolean;
export function isIntrinsicObject(value: any): boolean;
/**
 * Whether a value is a native promise, by its internal slot rather than anything the value or its prototype says.
 * @type {(value: *) => boolean}
 */
export const isPromise: (value: any) => boolean;
//# sourceMappingURL=primordials.d.mts.map