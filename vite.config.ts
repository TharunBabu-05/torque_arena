import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'

export default defineConfig({
  base: './',
  define: {
    'import.meta.env.VITE_BACKEND_URL': JSON.stringify(process.env.AMPLIFY_BACKEND_URL || ''),
    'import.meta.env.VITE_PUBLISHABLE_KEY': JSON.stringify(process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY || ''),
  },
  plugins: [{
    name: 'bundle-licenses',
    generateBundle() {
      const packages = ['three', '@dimforge/rapier3d-compat', '@fontsource/barlow',
        'peerjs', 'peerjs-js-binarypack', 'eventemitter3', 'webrtc-adapter', 'sdp', '@msgpack/msgpack',
        '@fontsource/barlow-condensed', '@fontsource/oxanium',
        '@aws-amplifygen3/backend-client-js', '@aws-amplifygen3/auth-js', '@aws-amplifygen3/postgrest-js']
      const source = packages.map(pkg =>
        pkg + '\n' + readFileSync('node_modules/' + pkg + '/LICENSE' + (pkg === 'webrtc-adapter' ? '.md' : ''), 'utf8')).join('\n\n')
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
