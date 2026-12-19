import {execFileSync} from 'node:child_process';
import {loadEnvFile} from 'node:process';
delete process.env.ADMIN_TOKEN;
loadEnvFile('.dev.vars');
const value=process.env.ADMIN_TOKEN;
if(!value)throw Error('请先运行 npm run build 生成本地管理员密钥。');
if(process.platform!=='darwin')throw Error('请从本机 .dev.vars 复制 ADMIN_TOKEN 的值。');
execFileSync('/usr/bin/pbcopy',[],{input:value,env:{},stdio:['pipe','ignore','inherit']});
console.log('本机管理员密钥已复制，请在 http://127.0.0.1:8792/admin 粘贴。用完请覆盖剪贴板。');
