import type { ProjectStarter } from "@felis/shared";
import { shellQuote } from "./project-clone.ts";

const ignore = (...lines: string[]) => `${lines.join("\n")}\n`;
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const viteTsconfig = (jsx: string) =>
  json({
    compilerOptions: {
      target: "ES2022",
      module: "ESNext",
      moduleResolution: "bundler",
      lib: ["ES2022", "DOM", "DOM.Iterable"],
      strict: true,
      jsx,
      noEmit: true,
      skipLibCheck: true,
      types: ["vite/client"],
    },
    include: ["src", "vite.config.ts"],
  });

const viteIndex = (entry: string) =>
  `<!doctype html>\n<html lang="fr">\n  <head><meta charset="utf-8" /><title>app</title></head>\n  <body><div id="app"></div><script type="module" src="${entry}"></script></body>\n</html>\n`;

/** Vite listens beyond localhost: the project's page opens it from outside its machine. */
const viteConfig = (plugin: string, from: string) =>
  `import ${plugin} from "${from}";\nimport { defineConfig } from "vite";\n\nexport default defineConfig({ plugins: [${plugin}()], server: { host: true } });\n`;

const vueTs: Record<string, string> = {
  "mise.toml": '[tools]\nnode = "22"\n',
  "package.json": json({
    name: "app",
    private: true,
    type: "module",
    scripts: { dev: "vite", build: "vue-tsc --noEmit && vite build" },
    dependencies: { vue: "^3.5.0" },
    devDependencies: {
      "@vitejs/plugin-vue": "^6.0.0",
      typescript: "~5.8.0",
      vite: "^7.0.0",
      "vue-tsc": "^3.0.0",
    },
  }),
  "vite.config.ts": viteConfig("vue", "@vitejs/plugin-vue"),
  "tsconfig.json": viteTsconfig("preserve"),
  "index.html": viteIndex("/src/main.ts"),
  "src/main.ts":
    'import { createApp } from "vue";\nimport App from "./App.vue";\n\ncreateApp(App).mount("#app");\n',
  "src/App.vue":
    '<script setup lang="ts">\nimport { ref } from "vue";\n\nconst count = ref(0);\n</script>\n\n<template>\n  <h1>Vue + TypeScript</h1>\n  <button type="button" @click="count++">Clics : {{ count }}</button>\n</template>\n',
  ".gitignore": ignore("node_modules", "dist"),
};

const reactTs: Record<string, string> = {
  "mise.toml": '[tools]\nnode = "22"\n',
  "package.json": json({
    name: "app",
    private: true,
    type: "module",
    scripts: { dev: "vite", build: "tsc --noEmit && vite build" },
    dependencies: { react: "^19.0.0", "react-dom": "^19.0.0" },
    devDependencies: {
      "@types/react": "^19.0.0",
      "@types/react-dom": "^19.0.0",
      "@vitejs/plugin-react": "^5.0.0",
      typescript: "~5.8.0",
      vite: "^7.0.0",
    },
  }),
  "vite.config.ts": viteConfig("react", "@vitejs/plugin-react"),
  "tsconfig.json": viteTsconfig("react-jsx"),
  "index.html": viteIndex("/src/main.tsx"),
  "src/main.tsx":
    'import { createRoot } from "react-dom/client";\nimport { App } from "./App.tsx";\n\ncreateRoot(document.querySelector("#app") as HTMLElement).render(<App />);\n',
  "src/App.tsx":
    'import { useState } from "react";\n\nexport function App() {\n  const [count, setCount] = useState(0);\n  return (\n    <>\n      <h1>React + TypeScript</h1>\n      <button type="button" onClick={() => setCount(count + 1)}>\n        Clics : {count}\n      </button>\n    </>\n  );\n}\n',
  ".gitignore": ignore("node_modules", "dist"),
};

const nodeServer: Record<string, string> = {
  "mise.toml": '[tools]\nnode = "22"\n',
  "package.json": json({
    name: "app",
    private: true,
    type: "module",
    scripts: { dev: "node --watch src/index.js", start: "node src/index.js" },
  }),
  "src/index.js":
    'import { createServer } from "node:http";\n\ncreateServer((_request, response) => {\n  response.end("Bonjour");\n}).listen(3000, "0.0.0.0");\n',
  ".gitignore": ignore("node_modules"),
};

/**
 * What each language starts a blank project with (D-182): its tools for `mise`
 * where the image does not already carry them, and a program that builds and
 * runs with the commands « Lancer » and « Vérifier » already guess (D-173).
 */
export const starterFiles: Record<ProjectStarter, Record<string, string>> = {
  "vue-ts": vueTs,
  "react-ts": reactTs,
  node: nodeServer,
  web: {
    "mise.toml": '[tools]\nnode = "22"\n',
    "package.json": `${JSON.stringify(
      {
        name: "app",
        private: true,
        type: "module",
        scripts: { dev: "vite", build: "vite build" },
        devDependencies: { vite: "^7.0.0" },
      },
      null,
      2,
    )}\n`,
    "index.html":
      '<!doctype html>\n<html lang="fr">\n  <head><meta charset="utf-8" /><title>app</title></head>\n  <body><div id="app"></div><script type="module" src="/src/main.js"></script></body>\n</html>\n',
    "src/main.js": 'document.querySelector("#app").textContent = "Bonjour";\n',
    ".gitignore": ignore("node_modules", "dist"),
  },
  python: {
    "mise.toml": '[tools]\npython = "3.13"\n',
    "main.py": 'print("Bonjour")\n',
    ".gitignore": ignore("__pycache__", ".venv"),
  },
  rust: {
    "mise.toml": '[tools]\nrust = "stable"\n',
    "Cargo.toml":
      '[package]\nname = "app"\nversion = "0.1.0"\nedition = "2021"\n',
    "src/main.rs": 'fn main() {\n    println!("Bonjour");\n}\n',
    ".gitignore": ignore("target"),
  },
  c: {
    "CMakeLists.txt":
      "cmake_minimum_required(VERSION 3.20)\nproject(app C)\nadd_executable(app main.c)\n",
    "main.c":
      '#include <stdio.h>\n\nint main(void) {\n  puts("Bonjour");\n  return 0;\n}\n',
    ".gitignore": ignore("build"),
  },
  go: {
    "mise.toml": '[tools]\ngo = "latest"\n',
    "go.mod": "module app\n\ngo 1.23\n",
    "main.go":
      'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Bonjour")\n}\n',
    ".gitignore": ignore("app"),
  },
};

/**
 * Writes the starter into a folder that holds nothing but `.git`, then makes
 * the first commit: a branch of its own, for a session, needs one (D-172).
 * Any other folder is left exactly as it is.
 */
export function starterScript(starter: ProjectStarter): string {
  const files = Object.entries(starterFiles[starter]);
  return [
    `[ -z "$(ls -A | grep -v '^\\.git$')" ] || exit 0`,
    ...files.flatMap(([path, content]) => [
      `mkdir -p "$(dirname ${shellQuote(path)})"`,
      `printf %s ${shellQuote(content)} > ${shellQuote(path)}`,
    ]),
    "git add -A",
    "git -c user.name=felis -c user.email=felis@localhost commit -qm 'Départ'",
  ].join("\n");
}
