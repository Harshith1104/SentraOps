import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";
export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/.runtime/**",
      "**/.venv/**",
      "**/playwright-report/**",
      "**/test-results/**",
    ],
  },
  { ...js.configs.recommended, files: ["**/*.mjs"] },
  { files: ["**/*.mjs"], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  ...tseslint.configs.recommended,
);
