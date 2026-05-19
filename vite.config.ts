import { defineConfig } from "vite";

// Relative base so one build deploys anywhere without reconfiguration —
// a GitHub Pages project site (served from /<repo>/), Vercel (served from
// /), or any sub-path. The app is a single page with no client-side
// routing, so relative asset URLs are all that's needed.
export default defineConfig({
  base: "./",
});
