import {DatabaseSync} from 'node:sqlite';
import {writeFileSync} from 'node:fs';

// Compare only pre-migration columns so additive schema changes remain legal.
// Never print player rows, cookies, password hashes or private draft contents.
const current=process.argv[2]||'data/infini-golf.sqlite';
const backup=process.argv[3]||'data/pre-daily-course.sqlite';
const output=process.argv[4]||'docs/evidence/daily-builder-database-migration.json';
const db=new DatabaseSync(current,{readOnly:true});
const quote=value=>'"'+value.replaceAll('"','""')+'"';
db.prepare('ATTACH DATABASE ? AS previous').run(backup);
const tables=db.prepare("SELECT name FROM previous.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({name})=>{
 const columns=db.prepare('PRAGMA previous.table_info('+quote(name)+')').all().map(({name})=>quote(name)).join(',');
 const oldCount=db.prepare('SELECT COUNT(*) AS n FROM previous.'+quote(name)).get().n;
 const currentCount=db.prepare('SELECT COUNT(*) AS n FROM main.'+quote(name)).get().n;
 const changedOrMissing=db.prepare('SELECT COUNT(*) AS n FROM (SELECT '+columns+' FROM previous.'+quote(name)+' EXCEPT SELECT '+columns+' FROM main.'+quote(name)+')').get().n;
 return {table:name,oldCount,currentCount,changedOrMissing};
});
const result={current,backup,checkedAt:new Date().toISOString(),scope:'Original rows compared across every prior table using every prior column. Additive columns/tables/rows are allowed; no private row values are emitted.',tables,originalRowsChangedOrMissing:tables.reduce((n,t)=>n+t.changedOrMissing,0)};
writeFileSync(output,JSON.stringify(result,null,2)+'\n');db.close();
console.log(JSON.stringify({tables:tables.length,originalRowsChangedOrMissing:result.originalRowsChangedOrMissing,output}));
if(result.originalRowsChangedOrMissing)process.exitCode=1;
