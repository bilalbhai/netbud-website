import {buildStaging} from './build.mjs';
import {inspectArtifact} from './prepare-cloudflare.mjs';
import {writeFile,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
export async function prepareProduction(){
 const root=fileURLToPath(new URL('../',import.meta.url));
 const bundle=await buildStaging(path.join(root,'.cache','netbud-production-'+randomUUID()),{environment:'production'});
 const files=await inspectArtifact(bundle);
 const vars=JSON.parse(await readFile(new URL('./config/production.example.json',import.meta.url),'utf8'));
 vars.APP_ORIGIN='https://netbud-production.pages.dev';
 await writeFile(path.join(bundle.target,'wrangler.json'),JSON.stringify({name:'netbud-production',pages_build_output_dir:'./public',compatibility_date:'2026-11-20',vars},null,2)+'\n');
 await writeFile(path.join(bundle.target,'artifact-review.json'),JSON.stringify({environment:'production',activation:'closed',privateFilesIncluded:false,files},null,2)+'\n');
 return {directory:bundle.target,publicDirectory:bundle.publicDir,files:files.length,activation:'closed'};
}
if(process.argv[1]===fileURLToPath(import.meta.url))console.log(JSON.stringify(await prepareProduction()));
