import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["dist", "playwright-report", "test-results"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    plugins: { "simple-import-sort": simpleImportSort },
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      // One import order everywhere; `npm run lint:fix` sorts them.
      "simple-import-sort/imports": "error",
      "simple-import-sort/exports": "error",
      // `import type` for types only (also required by `verbatimModuleSyntax`).
      "@typescript-eslint/consistent-type-imports": [
        "error",
        // `typeof import("…")` stays allowed: the tests use it to type mocked modules.
        { fixStyle: "inline-type-imports", disallowTypeAnnotations: false },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // Debug output must not ship; console.warn/error stay for real problems.
      "no-console": ["error", { allow: ["warn", "error"] }],
      eqeqeq: ["error", "always", { null: "ignore" }],
      "prefer-const": "error",
      "no-restricted-globals": [
        "error",
        {
          name: "confirm",
          message: "Use useConfirm() from shared/ui so dialogs match the app.",
        },
        {
          name: "alert",
          message: "Show the message in the page (ErrorBanner) instead of a browser alert.",
        },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "window",
          property: "confirm",
          message: "Use useConfirm() from shared/ui so dialogs match the app.",
        },
        {
          object: "window",
          property: "alert",
          message: "Show the message in the page (ErrorBanner) instead of a browser alert.",
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.property.name=/^toLocale(Date|Time)String$/]",
          message:
            "Dates are shown in Dhaka time with one format: use formatDate / formatDateTime / formatTime from shared/utils/date.",
        },
        {
          selector:
            "CallExpression[callee.property.name='toLocaleString'][callee.object.type='NewExpression'][callee.object.callee.name='Date']",
          message:
            "Dates are shown in Dhaka time with one format: use formatDateTime from shared/utils/date.",
        },
      ],
    },
  },
  {
    // The route table defines lazy page components and exports the router object; it is not a
    // component module, so fast refresh does not apply.
    files: ["src/app/router.tsx"],
    rules: { "react-refresh/only-export-components": "off" },
  },
  {
    // Playwright specs and config run in Node, not in the browser.
    files: ["e2e/**/*.ts", "playwright.config.ts"],
    languageOptions: { globals: globals.node },
    rules: { "no-console": "off" },
  },
]);
