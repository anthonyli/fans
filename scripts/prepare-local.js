import { randomBytes } from 'node:crypto';
import { chmodSync, readdirSync, readFileSync, copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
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
// Warm only the public chunks shared with the fan site. Admin code still requires a session.
const index=readFileSync('.web/index.html','utf8');
const common=index.match(/<link rel="modulepreload"[^>]+>/g)??[];
const fonts=readdirSync('.web/assets').filter(name=>name.endsWith('.woff2'))
  .map(name=>`<link rel="preload" as="font" type="font/woff2" crossorigin href="/assets/${name}">`);
writeFileSync('.web/index.html',index.replace('</head>',fonts.join('\n')+'\n</head>'));
for(const page of ['admin','login']){
  const html=readFileSync('web/'+page+'/index.html','utf8');
  writeFileSync('.web/'+page+'.html',html.replace('</title>','</title>\n'+common.join('\n')));
}
writeFileSync('.web/admin.css',readFileSync('web/admin/admin.css','utf8')+'\n'+readFileSync('web/shared/revenue.css','utf8'));
copyFileSync('web/login/login.js','.web/login.js');
for(const path of ['vendor/JsBarcode.code128.min.js',
  'vendor/read-code128.min.js','vendor/jsbarcode-LICENSE.txt','vendor/zxing-LICENSE.txt']){
  copyFileSync(path,'.web/'+path);
}

for(const [family,weight] of [['manrope',500],['manrope',600],['cormorant-garamond',500]]){
  copyFileSync('node_modules/@fontsource/'+family+'/files/'+family+'-latin-'+weight+'-normal.woff2',
    '.web/vendor/'+family+'-'+weight+'.woff2');
}

// Copy only public files. Coffee's security headers are applied by serveCoffee.
mkdirSync('.web/coffee',{recursive:true});
for(const name of ['index.html','style.css','app.js','history.js','wechat.png','icon.svg']){
  copyFileSync('node_modules/coffee/public/'+name,'.web/coffee/'+name);
}
