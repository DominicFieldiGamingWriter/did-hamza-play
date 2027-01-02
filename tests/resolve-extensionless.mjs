export async function resolve(specifier, context, nextResolve) {
  if (specifier === "next/cache" || specifier === "next/cache.js") {
    return {
      url: new URL("./next-cache-stub.mjs", import.meta.url).href,
      shortCircuit: true
    };
  }
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (specifier === "next/server" || specifier === "next/server.js") {
      return {
        url: new URL("./next-server-stub.mjs", import.meta.url).href,
        shortCircuit: true
      };
    }
    if (
      specifier.startsWith(".") &&
      !specifier.endsWith(".ts") &&
      !specifier.endsWith(".mjs") &&
      !specifier.endsWith(".js") &&
      !specifier.endsWith(".json")
    ) {
      return nextResolve(`${specifier}.ts`, context);
    }
    throw error;
  }
}
