// The compiled app and its scientific datasets live side by side in docs/.
// Keep the data directory intact when regenerating application assets.
export default {
  base: './',
  build: {
    outDir: 'docs',
    emptyOutDir: false,
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.endsWith('/src/panels.json')) return 'workbook'
        }
      }
    }
  }
}
