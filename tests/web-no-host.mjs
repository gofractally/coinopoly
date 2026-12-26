// The optional local model driver in tools/ai-service is unavailable here.
// Its production MessageChannel API is still tested with in-memory providers.
export function resolve() { throw Error("Native model drivers are unavailable in browser tests"); }
export { resolve as pathToFileURL };
