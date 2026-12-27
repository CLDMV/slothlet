declare const _default: ({
    host: string;
    wrap: {
        toExponential: string;
        toFixed: string;
        toPrecision: string;
        toString: string;
        valueOf: string;
        toLocaleString: string;
        "Symbol.toPrimitive"?: undefined;
    };
    getters: {
        description?: undefined;
    };
    generic: never[];
} | {
    host: string;
    wrap: {
        toString: string;
        valueOf: string;
        toExponential?: undefined;
        toFixed?: undefined;
        toPrecision?: undefined;
        toLocaleString?: undefined;
        "Symbol.toPrimitive"?: undefined;
    };
    getters: {
        description?: undefined;
    };
    generic: string[];
} | {
    host: string;
    wrap: {
        toString: string;
        valueOf: string;
        "Symbol.toPrimitive": string;
        toExponential?: undefined;
        toFixed?: undefined;
        toPrecision?: undefined;
        toLocaleString?: undefined;
    };
    getters: {
        description: string;
    };
    generic: string[];
} | {
    host: string;
    wrap: {
        toLocaleString: string;
        toString: string;
        valueOf: string;
        toExponential?: undefined;
        toFixed?: undefined;
        toPrecision?: undefined;
        "Symbol.toPrimitive"?: undefined;
    };
    getters: {
        description?: undefined;
    };
    generic: string[];
})[];
export default _default;
//# sourceMappingURL=primitives.d.mts.map