import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// The tools of the admin MCP server. They call admin.ts, and the server sets the caller for them.
const ADMIN_MCP_TOOLS = ["src/lib/adminmcpapps.ts", "src/lib/adminmcpsite.ts", "src/lib/adminmcpusers.ts"];
const ADMIN_CODE = {
  regex: "(^\\./|/lib/)admin$",
  message: "Admin code: import it only under src/app/admin/ and in the tool files of the admin MCP server.",
};
const ADMIN_CALLER = {
  regex: "(^\\./|/lib/)adminmcpcaller$",
  message: "Only src/lib/adminmcpserver.ts sets the admin MCP caller, and only src/lib/admin.ts reads it.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  // Admin code only in the admin area and its MCP server, so no normal page can use it by mistake.
  {
    files: ["**/*.{ts,tsx}"],
    ignores: ["src/app/admin/**", "src/lib/admin.ts", "src/lib/adminmcpserver.ts", "src/lib/adminmcp.test.ts", ...ADMIN_MCP_TOOLS],
    rules: {
      "no-restricted-imports": ["error", { patterns: [ADMIN_CODE, ADMIN_CALLER] }],
    },
  },
  {
    files: ["src/app/admin/**/*.{ts,tsx}", ...ADMIN_MCP_TOOLS],
    rules: {
      "no-restricted-imports": ["error", { patterns: [ADMIN_CALLER] }],
    },
  },
  {
    files: ["src/lib/adminmcpserver.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [ADMIN_CODE] }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Playwright output (make e2e).
    "e2e/.auth/**",
    "e2e/.results/**",
    "e2e/.report/**",
  ]),
]);

export default eslintConfig;
