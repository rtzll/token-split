import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "token-split",
    compatibilityDate: "2026-12-27",
    domains: ["token-split.christianrotzoll.com"],
    workersDev: false,
    previewUrls: false,
  },
});
