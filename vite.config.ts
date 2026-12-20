import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function disableDisabledHmrClientTransport(): Plugin {
  return {
    name: 'disable-disabled-hmr-client-transport',
    apply: 'serve',
    enforce: 'post',
    transform(code, id) {
      if (id.includes('/vite/dist/client/client.mjs') || id.includes('\\vite\\dist\\client\\client.mjs')) {
        return code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          '/* HMR disabled: skipped WebSocket transport connection */'
        );
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [react(), disableDisabledHmrClientTransport()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    hmr: false,
    ws: false,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
});
