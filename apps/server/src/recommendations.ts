import {z} from 'zod';
import type {FastifyInstance} from 'fastify';
import {HOLES,PACKS} from '@infini-golf/content';
import type {HoleSnapshot,RecommendationsPage} from '@infini-golf/shared';
import {type Context,parse} from './context.ts';

/** Rank metadata in the database; only three complete snapshot payloads leave it. */
export function recommendationQuery(source:HoleSnapshot,dialect:'sqlite'|'postgres'){
  // Both databases store validated snapshot JSON as text. These are fixed field
  // names, not user-generated SQL; all source values remain bound parameters.
  const field=(name:'packId'|'difficulty')=>dialect==='postgres'?`(h.json::jsonb->>'${name}')`:`json_extract(h.json,'$.${name}')`;
  const args:Array<string|number>=[source.id],order:string[]=[];
  if(source.creatorId!=='studio'){
    order.push('CASE WHEN h.creator_id=? THEN 0 ELSE 1 END');args.push(source.creatorId);
  }else if(source.packId){
    const samePack=`h.creator_id=? AND ${field('packId')}=?`;
    const progression=PACKS.filter(pack=>!pack.sampleBrand),packIndex=progression.findIndex(pack=>pack.id===source.packId);
    if(packIndex>=0&&progression[packIndex].holeIds.at(-1)===source.id){
      // Finishing an official collection advances through the authored ladder.
      // Latest removed holes are already excluded below; if a whole collection
      // is unavailable, the next remaining collection supplies the continuation.
      const following=progression.slice(packIndex+1).flatMap(pack=>pack.holeIds);
      if(following.length){
        order.push(`CASE WHEN h.creator_id='studio' THEN CASE h.id ${following.map(()=> 'WHEN ? THEN ?').join(' ')} ELSE ${following.length} END ELSE ${following.length} END`);
        args.push(...following.flatMap((holeId,index)=>[holeId,index]));
      }
      // After the last available lesson, offer another public green before
      // looping back to an earlier lesson from the just-completed collection.
      order.push(`CASE WHEN ${samePack} THEN 1 ELSE 0 END`);args.push('studio',source.packId);
    }
    order.push(`CASE WHEN ${samePack} THEN 0 ELSE 1 END`);args.push('studio',source.packId);
    const sourceIndex=HOLES.findIndex(hole=>hole.id===source.id);
    const rotated=[...HOLES.slice(sourceIndex+1),...HOLES.slice(0,sourceIndex+1)].filter(hole=>hole.id!==source.id&&hole.packId===source.packId);
    if(rotated.length){
      order.push(`CASE WHEN ${samePack} THEN CASE h.id ${rotated.map(()=> 'WHEN ? THEN ?').join(' ')} ELSE ${rotated.length} END ELSE 0 END`);
      args.push('studio',source.packId,...rotated.flatMap((hole,index)=>[hole.id,index]));
    }
  }
  order.push(`CASE WHEN ${field('difficulty')}=? THEN 0 ELSE 1 END`,'h.id ASC');args.push(source.difficulty);
  // Choose MAX before applying removal, so a hidden latest snapshot cannot
  // resurrect an earlier version. Drafts and dated Daily holes use other tables.
  const sql='SELECT h.json FROM holes h JOIN (SELECT id,MAX(version) version FROM holes GROUP BY id) latest ON latest.id=h.id AND latest.version=h.version WHERE h.id<>? AND h.removed=0 ORDER BY '+order.join(',')+' LIMIT 3';
  return {sql,args};
}

export function registerRecommendations(app:FastifyInstance,ctx:Context){
  app.get('/api/holes/:id/recommendations',async request=>{
    const {id}=parse<{id:string}>(z.object({id:z.string().min(1).max(100)}).strict(),request.params);
    const {v}=parse<{v:number}>(z.object({v:z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER)}).strict(),request.query);
    const source=await ctx.readHole(id,v),query=recommendationQuery(source,ctx.db.kind);
    const rows=await ctx.db.prepare(query.sql).all(...query.args);
    return {items:rows.map(row=>{
      const hole=JSON.parse(row.json) as HoleSnapshot;
      const relation=source.creatorId!=='studio'&&hole.creatorId===source.creatorId?'creator':source.creatorId==='studio'&&hole.creatorId==='studio'&&!!source.packId&&hole.packId===source.packId?'collection':'explore';
      return {hole,relation};
    })} satisfies RecommendationsPage;
  });
}
