declare const _default: ({
    host: string;
    wrap: {
        get: string;
        set: string;
        has: string;
        delete: string;
        getOrInsert: string;
        getOrInsertComputed: string;
        add?: undefined;
        deref?: undefined;
    };
    callbacks: {
        getOrInsertComputed: number;
    };
    generic: string[];
} | {
    host: string;
    wrap: {
        has: string;
        add: string;
        delete: string;
        get?: undefined;
        set?: undefined;
        getOrInsert?: undefined;
        getOrInsertComputed?: undefined;
        deref?: undefined;
    };
    generic: string[];
    callbacks?: undefined;
} | {
    host: string;
    wrap: {
        deref: string;
        get?: undefined;
        set?: undefined;
        has?: undefined;
        delete?: undefined;
        getOrInsert?: undefined;
        getOrInsertComputed?: undefined;
        add?: undefined;
    };
    generic: string[];
    callbacks?: undefined;
})[];
export default _default;
//# sourceMappingURL=weak.d.mts.map