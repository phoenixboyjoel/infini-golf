import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
export default defineConfig({root:path.resolve('apps/web/portal'),base:'./',publicDir:false,plugins:[react()],build:{outDir:'../../../dist/portal',emptyOutDir:true,chunkSizeWarningLimit:3200}});
