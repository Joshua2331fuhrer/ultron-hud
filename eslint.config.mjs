import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";

export default [
  {
    ignores: ["dist/**/*", "functions/**/*", "node_modules/**/*", "public/**/*"],
  },
  firebaseRulesPlugin.configs["flat/recommended"],
];
