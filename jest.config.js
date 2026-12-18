module.exports = {
  testEnvironment: "node",
  // Only our tests. src/js/abcjs is a vendored fork with its own browser test suite.
  roots: ["<rootDir>/test"],
  moduleNameMapper: {
    // "config" is a webpack alias (see resolve.alias in webpack.config.js).
    "^config$": "<rootDir>/test/support/config.js",
  },
};
