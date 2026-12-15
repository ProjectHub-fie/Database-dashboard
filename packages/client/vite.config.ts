import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { buildVersionInfo, versionFile, versionMetaTags } from './src/lib/build-version'

/**
 * One build identity for all three artifacts of a deployment: the HTML shell
 * (meta tags), the bundle (`__APP_VERSION__`) and `version.json`. They are
 * derived from a single `info` object so a shell can never advertise a version
 * its assets do not implement.
 */
function buildVersionPlugin(info: ReturnType<typeof buildVersionInfo>): Plugin {
  return {
    name: 'dbh-build-version',
    transformIndexHtml: () => versionMetaTags(info),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: versionFile(info) })
    },
  }
}

const buildInfo = buildVersionInfo(process.env)

export default defineConfig({
  plugins: [react(), buildVersionPlugin(buildInfo)],
  define: {
    __APP_VERSION__: JSON.stringify(buildInfo.version),
    __BUILD_TIME__: JSON.stringify(buildInfo.builtAt),
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          codemirror: ['@uiw/react-codemirror', '@codemirror/lang-sql', '@codemirror/view', '@codemirror/state', '@codemirror/commands', '@codemirror/search', '@codemirror/autocomplete', '@codemirror/language'],
          icons: ['lucide-react'],
        },
      },
    },
  },
})
