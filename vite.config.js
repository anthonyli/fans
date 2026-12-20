import {defineConfig} from 'vite';
import './shared/rewards.js';
export default defineConfig({
 root:'web/fans',
 define:{__SHARES__:JSON.stringify(globalThis.demoRewards.shares),__PROMOTION_TENTHS__:globalThis.demoRewards.promotionTenths,__LEVELS__:JSON.stringify(globalThis.demoRewards.levels)},
 build:{outDir:'../../.web',emptyOutDir:true,chunkSizeWarningLimit:700,
  rollupOptions:{
   preserveEntrySignatures:'exports-only',
   input:{index:'web/fans/index.html',admin:'web/admin/main.tsx'},
   output:{entryFileNames:chunk=>chunk.name==='admin'?'admin.js':'assets/[name]-[hash].js'}
  }
 },
 server:{proxy:{'/api':'http://127.0.0.1:8792','/vendor':'http://127.0.0.1:8792'}}
});
