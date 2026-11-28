import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';

const directory='docs/evidence',prefix=process.argv[2]||'daily-builder-';
const reports=readdirSync(directory).filter(name=>name.startsWith(prefix)&&name.endsWith('-results.json')).map(name=>({name,data:JSON.parse(readFileSync(path.join(directory,name),'utf8'))})).filter(({data})=>data.config&&Array.isArray(data.suites)&&data.stats?.startTime).sort((a,b)=>Date.parse(a.data.stats.startTime)-Date.parse(b.data.stats.startTime));
const latest=new Map();
function visit(suite,report,ancestry=[]){
 const branch=[...ancestry,suite.title].filter(Boolean);
 for(const spec of suite.specs||[])for(const test of spec.tests||[]){
  const result=test.results?.at(-1);if(!result)continue; // Unrun after fail-fast is not a pass or skip.
  const key=[test.projectName,spec.file,...branch,spec.title].join('|');
  latest.set(key,{project:test.projectName,file:spec.file,title:[...branch,spec.title].join(' › '),status:result.status,durationMs:result.duration,report:report.name});
 }
 for(const child of suite.suites||[])visit(child,report,branch);
}
for(const report of reports)for(const suite of report.data.suites)visit(suite,report);
const cases=[...latest.values()].sort((a,b)=>[a.project,a.file,a.title].join().localeCompare([b.project,b.file,b.title].join()));
const counts=cases.reduce((all,c)=>({...all,[c.status]:(all[c.status]||0)+1}),{});
const output={generatedAt:new Date().toISOString(),method:'Latest executed result for each project/file/suite/title, in report start-time order. Earlier failures remain in the source reports. Unrun fail-fast entries never replace an executed result.',counts,reports:reports.map(({name,data})=>({name,...data.stats,runnerErrorCount:data.errors?.length||0})),cases};
const destination=path.join(directory,prefix+'acceptance-ledger.json');writeFileSync(destination,JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({destination,counts,reports:reports.length}));
if(cases.some(c=>!['passed','skipped'].includes(c.status)))process.exitCode=1;
