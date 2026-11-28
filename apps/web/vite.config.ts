import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
export default defineConfig({root:path.resolve('apps/web'),define:{__BUILD_ID__:JSON.stringify(new Date().toISOString().replace(/[^0-9]/g,''))},plugins:[react()],server:{port:5173,strictPort:true,proxy:{'/api':'http://127.0.0.1:3100','/preview':'http://127.0.0.1:3100'}},build:{outDir:'../../dist/web',emptyOutDir:true,chunkSizeWarningLimit:3200,rollupOptions:{input:{index:path.resolve('apps/web/index.html'),sw:path.resolve('apps/web/src/service-worker.ts')},output:{entryFileNames:chunk=>chunk.name==='sw'?'sw.js':'assets/[name]-[hash].js'}}}});
