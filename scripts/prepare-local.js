import { randomBytes } from 'node:crypto';
import { chmodSync, readFileSync, copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
if(!existsSync('.dev.vars')){
  writeFileSync('.dev.vars','PIN_PEPPER='+randomBytes(32).toString('hex')+'\n',{mode:0o600,flag:'wx'});
}
chmodSync('.dev.vars',0o600);
const previous=readFileSync('.dev.vars','utf8');
let config=previous.replace(/^LOCAL_ADMIN=.*(?:\r?\n|$)/gm,'');
if(!/^ADMIN_TOKEN=/m.test(config))config=config.trimEnd()+'\nADMIN_TOKEN='+randomBytes(32).toString('hex')+'\n';
if(config!==previous)writeFileSync('.dev.vars',config);
// Worker routes protect admin assets. Never publish .web as a static site.
mkdirSync('.web/vendor',{recursive:true});
for(const page of ['admin','login']){
  copyFileSync('web/'+page+'/index.html','.web/'+page+'.html');
}
copyFileSync('web/admin/admin.css','.web/admin.css');
copyFileSync('web/login/login.js','.web/login.js');
for(const path of ['vendor/JsBarcode.code128.min.js',
  'vendor/read-code128.min.js','vendor/jsbarcode-LICENSE.txt','vendor/zxing-LICENSE.txt']){
  copyFileSync(path,'.web/'+path);
}

for(const [family,weight] of [['manrope',500],['manrope',600],['cormorant-garamond',500]]){
  copyFileSync('node_modules/@fontsource/'+family+'/files/'+family+'-latin-'+weight+'-normal.woff2',
    '.web/vendor/'+family+'-'+weight+'.woff2');
}
