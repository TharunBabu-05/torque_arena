import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'

export default defineConfig({
  base: './',
  plugins: [{
    name: 'bundle-licenses',
    generateBundle() {
      const packages = ['three', '@dimforge/rapier3d-compat', '@fontsource/barlow',
        '@fontsource/barlow-condensed', '@fontsource/oxanium']
      const source = packages.map(pkg =>
        pkg + '\n' + readFileSync('node_modules/' + pkg + '/LICENSE', 'utf8')).join('\n\n')
      this.emitFile({ type: 'asset', fileName: 'licenses.txt', source })
    },
  }],
  build: {
    // Rapier's compatibility bundle includes the WASM binary.
    chunkSizeWarningLimit: 4500,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'physics', test: /@dimforge/ },
            { name: 'graphics', test: /node_modules[\\/]three[\\/]/ },
          ],
        },
      },
    },
  },
})
