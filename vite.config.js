export default {
  build: { license: { fileName: "licenses/dependencies.md" } },
  server: {
    proxy: { "/api": "http://127.0.0.1:8000" },
    fs: { deny: ["**/data/**", "**/model/**", "**/.venv/**"] },
  },
};
