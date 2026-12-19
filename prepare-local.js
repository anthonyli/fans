import { randomBytes } from 'node:crypto';
import { appendFileSync, readFileSync, copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
if(!existsSync('.dev.vars')){
  writeFileSync('.dev.vars','PIN_PEPPER='+randomBytes(32).toString('hex')+'\n',{mode:0o600,flag:'wx'});
}
if(!/^LOCAL_ADMIN=/m.test(readFileSync('.dev.vars','utf8')))appendFileSync('.dev.vars','\nLOCAL_ADMIN=1\n');
// Serve only the fan-facing files. Keep the local simulator and database private.
mkdirSync('.web/vendor',{recursive:true});
for(const path of ['admin.html','admin.js','vendor/JsBarcode.code128.min.js',
  'vendor/read-code128.min.js','vendor/jsbarcode-LICENSE.txt','vendor/zxing-LICENSE.txt']){
  copyFileSync(path,'.web/'+path);
}
