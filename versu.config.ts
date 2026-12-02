// Versu configuration - https://versuhq.github.io/guide/config/configuration-file
// Used by .github/workflows/release.yml. Versu's default commit types apply: every
// conventional commit bumps at least a patch, feat a minor, breaking changes a major.
// For typed options (versioning, changelog or release templates), add @versu/core as a
// dev dependency and use `satisfies VersuConfig` from it.
export default {
  // Loaded explicitly instead of scanning node_modules
  plugins: ["@versu/plugin-node"],
};
