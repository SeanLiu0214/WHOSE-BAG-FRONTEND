import {readFileSync} from 'node:fs';
import ts from 'typescript';
const urls=new Map();
function moduleURL(url){if(urls.has(url.href))return urls.get(url.href);let source=readFileSync(url,'utf8');source=source.replace(/from\s+(['"])(\.[^'"]+)\1/g,(_,quote,path)=>`from ${JSON.stringify(moduleURL(new URL(path.endsWith('.ts')?path:path+'.ts',url)))}`);const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;const result='data:text/javascript;base64,'+Buffer.from(js).toString('base64');urls.set(url.href,result);return result;}
export const loadModule=url=>import(moduleURL(url));
