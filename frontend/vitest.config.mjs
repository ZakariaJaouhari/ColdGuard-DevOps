export default {
  esbuild: { jsx: 'automatic' },
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./tests/setup.mjs'],
    include: ['tests/**/*.test.jsx'],
  },
};
