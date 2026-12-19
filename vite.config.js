import {defineConfig} from 'vite';
export default defineConfig({
 root:'web',
 build:{outDir:'../.web',emptyOutDir:true,chunkSizeWarningLimit:700},
 server:{proxy:{'/api':'http://127.0.0.1:8792','/vendor':'http://127.0.0.1:8792'}}
});
