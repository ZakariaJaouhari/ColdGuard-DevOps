export default {
  esbuild: { jsx: 'automatic' },
  test: {
    globals: true,
    reporters: process.env.CI ? ['default', 'junit'] : ['default'],
    outputFile: { junit: 'reports/vitest.xml' },
    environment: 'node',
    setupFiles: ['./tests/setup.mjs'],
    include: ['tests/**/*.test.jsx'],
  },
};
