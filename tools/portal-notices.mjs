import {readFile,writeFile} from 'node:fs/promises';
const packages=['react','react-dom','scheduler','three','lucide-react','zod','@dimforge/rapier2d-deterministic-compat','@fontsource/dm-sans'];
const sections=['infini.golf — Practice edition\nOriginal game code, course layouts and procedural art: Phoenix Feather Studios.\nThe bundled third-party components retain their own licenses below.'];
sections.push(await readFile('apps/web/public/ASSET_CREDITS.txt','utf8'));
for(const pack of ['nature','minigolf'])sections.push(await readFile(`assets/sources/kenney-${pack}/License.txt`,'utf8'));
for(const name of packages){
 const directory='node_modules/'+name;
 const metadata=JSON.parse(await readFile(directory+'/package.json','utf8'));
 sections.push(`${name} ${metadata.version}\n${await readFile(directory+'/LICENSE','utf8')}`);
}
await writeFile('dist/portal/THIRD_PARTY_NOTICES.txt',sections.join('\n\n'+'='.repeat(72)+'\n\n'));
