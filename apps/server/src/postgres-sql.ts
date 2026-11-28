import {TABLE_COLUMNS} from './postgres-schema.ts';

/** The application's small SQLite dialect, translated without touching quoted values. */
export function postgresSql(input:string):string {
 let sql=input.trim(),ignore=/^INSERT\s+OR\s+IGNORE\b/i.test(sql),replace=/^INSERT\s+OR\s+REPLACE\b/i.test(sql);
 sql=sql.replace(/^INSERT\s+OR\s+(?:IGNORE|REPLACE)\b/i,'INSERT');
 const insert=sql.match(/^INSERT\s+INTO\s+([a-z_]+)\s+VALUES\b/i);
 if(insert){const columns=TABLE_COLUMNS[insert[1]];if(!columns)throw Error('An implicit INSERT needs an explicit database column contract.');sql=sql.replace(insert[0],`INSERT INTO ${insert[1]} (${columns.join(',')}) VALUES`);}
 if(replace)throw Error('INSERT OR REPLACE is not supported: specify an explicit conflict target and update columns.');
 if(ignore)sql=sql.replace(/;?\s*$/,' ON CONFLICT DO NOTHING');
 sql=sql.replace(/json_extract\(\s*([\w.]+)\s*,\s*'\$\.par'\s*\)/gi,"(($1)::jsonb->>'par')::integer");
 sql=sql.replace(/\bMAX\(elapsed_ms\s*,/gi,'GREATEST(elapsed_ms,');
 sql=sql.replace(/\bgroup_concat\(\s*([\w.]+)\s*,\s*('[^']*')\s*\)/gi,'string_agg(($1)::text,$2)');
 sql=sql.replace(/\bgroup_concat\(\s*([\w.]+)\s*\)/gi,"string_agg(($1)::text,',')");
 sql=sql.replace(/strftime\('%Y-%m-%dT%H:%M:%fZ'\s*,\s*'now'\)/gi,`to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`);
 let out='',parameter=0;
 for(let i=0;i<sql.length;){
  const c=sql[i];
  if(c==="'"||c==='"'){
   const quote=c,start=i++;while(i<sql.length){if(sql[i++]===quote){if(sql[i]===quote){i++;continue;}break;}}out+=sql.slice(start,i);continue;
  }
  if(c==='-'&&sql[i+1]==='-'){const end=sql.indexOf('\n',i);if(end<0){out+=sql.slice(i);break;}out+=sql.slice(i,end+1);i=end+1;continue;}
  if(c==='/'&&sql[i+1]==='*'){const end=sql.indexOf('*/',i+2);if(end<0)throw Error('Unterminated SQL comment.');out+=sql.slice(i,end+2);i=end+2;continue;}
  if(c==='?'){out+='$'+(++parameter);i++;continue;}
  if(/[A-Za-z_]/.test(c)){const word=sql.slice(i).match(/^[A-Za-z_][A-Za-z_0-9]*/)![0];out+=word.toLowerCase()==='rowid'?'_rowid':/[a-z]/.test(word)&&/[A-Z]/.test(word)?`"${word}"`:word;i+=word.length;continue;}
  out+=c;i++;
 }
 out=out.replace(/(\$\d+)\s+IS\s+(NOT\s+)?NULL\b/gi,'$1::text IS $2NULL');
 return out;
}

export function postgresExtensionDdl(sql:string):string {
 return sql.replace(/\bINTEGER\b/g,'BIGINT').replace(/\bBLOB\b/g,'BYTEA');
}
