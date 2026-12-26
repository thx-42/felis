declare const config: {
  extends: readonly string[];
  rules: {
    "type-enum": readonly [number, string, readonly string[]];
    "scope-enum": readonly [number, string, readonly string[]];
    "subject-case": readonly [number];
  };
};
export default config;
