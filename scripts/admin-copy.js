import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';

const args=process.argv.slice(2);
if(args.length && (args.length!==1||args[0]!=='--remote'))throw Error('用法 npm run admin:copy [-- --remote]');
const remote=args[0]==='--remote';
const path=remote?'.env.fans-production.json':'.dev.vars';
const raw=readFileSync(path,'utf8');
const value=(remote?JSON.parse(raw):parseEnv(raw)).ADMIN_TOKEN;
if(typeof value!=='string'||!value)throw Error(path+' 缺少 ADMIN_TOKEN。');
if(process.platform!=='darwin')throw Error('请从本机 '+path+' 复制 ADMIN_TOKEN 的值。');
execFileSync('/usr/bin/pbcopy',[],{input:value,env:{},stdio:['pipe','ignore','inherit']});
console.log((remote?'线上':'本机')+'管理员密钥已复制，请粘贴到对应的后台。用完请覆盖剪贴板。');
