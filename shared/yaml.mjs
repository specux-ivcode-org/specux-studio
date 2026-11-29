const yamlModule = typeof process !== "undefined" && process.versions?.node
  ? await import("../frontend/node_modules/yaml/browser/index.js")
  : await import("yaml");

export const { parse, parseDocument, stringify } = yamlModule;
