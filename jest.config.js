module.exports = {
  testEnvironment: "node",
  // Only our tests. src/js/abcjs is a vendored fork with its own browser test suite.
  roots: ["<rootDir>/test"],
  // folktabs-core is source, so it is compiled too
  transformIgnorePatterns: ["/node_modules/(?!folktabs-core/)"],
  moduleNameMapper: {
    // "config" is a webpack alias (see resolve.alias in webpack.config.js).
    "^config$": "<rootDir>/test/support/config.js",
  },
};
