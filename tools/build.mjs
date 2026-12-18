import {cp,rm,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';

const root=new URL('../',import.meta.url);
const target=new URL('dist/',root);
await rm(target,{recursive:true,force:true});
await cp(new URL('src/',root),target,{recursive:true});
await cp(new URL('LICENSE',root),new URL('LICENSE',target));
const commit=process.env.GITHUB_SHA??execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
await writeFile(new URL('build.json',target),JSON.stringify({release:'Pre-Beta 1',commit})+'\n');
