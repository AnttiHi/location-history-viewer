import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default [
    { ignores: ["dist"] },
    js.configs.recommended,
    {
        files: ["**/*.{js,jsx}"],
        languageOptions: {
            globals: globals.browser,
            parserOptions: { ecmaFeatures: { jsx: true } },
        },
        plugins: { "react-hooks": reactHooks },
        rules: {
            "react-hooks/rules-of-hooks": "error",
            "react-hooks/exhaustive-deps": "error",
            // React is imported in every component file, although JSX no longer needs it.
            "no-unused-vars": ["error", { varsIgnorePattern: "^React$" }],
        },
    },
    { files: ["**/*.test.{js,jsx}"], languageOptions: { globals: { ...globals.vitest, global: "readonly" } } },
];
