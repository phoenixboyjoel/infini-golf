import {describe, expect, it} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import Fastify from 'fastify';
import {HOLES} from '@infini-golf/content';
import {canonicalString} from '@infini-golf/shared';
import {creatorDisplayName, sourceCreatorDisplayName} from '../apps/web/src/branding';
import {DailyView, type Daily} from '../apps/web/src/GameModes';
import {registerPages} from '../apps/server/src/pages';
import type {Context} from '../apps/server/src/context';

describe('display compatibility for published studio credits', () => {
  it('renames the official legacy credit without modifying snapshot or hash inputs', () => {
    const hole = Object.freeze({...HOLES[0], creatorName:'CREATE.GOLF Studio', hash:'immutable-published-hash'});
    const before = canonicalString(hole);
    expect(creatorDisplayName(hole)).toBe('infini.golf Studio');
    expect(canonicalString(hole)).toBe(before);
    expect(hole.creatorName).toBe('CREATE.GOLF Studio');
    expect(hole.hash).toBe('immutable-published-hash');
  });
  it('preserves user names and other studio names', () => {
    expect(creatorDisplayName({creatorId:'player-1',creatorName:'CREATE.GOLF Studio'})).toBe('CREATE.GOLF Studio');
    expect(creatorDisplayName({creatorId:'studio',creatorName:'Mira’s studio'})).toBe('Mira’s studio');
    expect(creatorDisplayName({creatorId:'studio',creatorName:'infini.golf Studio'})).toBe('infini.golf Studio');
  });
  it('updates known official remix credits while keeping unknown source attribution intact', () => {
    const source = Object.freeze({holeId:'hello-cup',version:1,creatorName:'CREATE.GOLF Studio'});
    expect(sourceCreatorDisplayName(source)).toBe('infini.golf Studio');
    expect(sourceCreatorDisplayName({...source,holeId:'user-published-hole'})).toBe('CREATE.GOLF Studio');
    expect(source.creatorName).toBe('CREATE.GOLF Studio');
  });
  it('renders current branding in share metadata while retaining the original snapshot', async () => {
    const app = Fastify();
    const hole = Object.freeze({...HOLES[0],creatorName:'CREATE.GOLF Studio',hash:'original-hash'});
    const before = canonicalString(hole);
    registerPages(app,{origin:'http://localhost',readHole:()=>hole} as unknown as Context);
    try {
      const response = await app.inject('/h/hello-cup?v=1');
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain('by infini.golf Studio');
      expect(response.body).toContain('Hello, Cup — infini.golf');
      expect(response.body).not.toContain('CREATE.GOLF Studio');
      expect(canonicalString(hole)).toBe(before);
    } finally {await app.close();}
  });
});

const baseDaily: Daily = {id:'2026-09-22',date:'2026-09-22',hole:HOLES[0],holeId:HOLES[0].id,version:1,title:HOLES[0].title,available:true,resetAt:'2026-09-23T00:00:00Z',archived:false,best:null,archive:[]};
const dailyMarkup = (daily:Daily) => renderToStaticMarkup(createElement(DailyView,{daily,loading:false,busy:false,onPlay:()=>{},onDate:()=>{},onShare:()=>{}}));
describe('unavailable daily presentation', () => {
  it('renders a safe unavailable state for a removed or unassigned daily', () => {
    const markup = dailyMarkup({...baseDaily,hole:null,holeId:null,version:null,available:false,title:'Unavailable course'});
    expect(markup).toContain('This green is unavailable.');
    expect(markup).toContain('Course unavailable');
    expect(markup).toMatch(/<button[^>]*disabled=""/);
    expect(markup).not.toContain('course preview');
    expect(markup).not.toContain('Share this daily');
  });
  it('keeps today playable when one archive entry is unavailable and hides its old title', () => {
    const markup = dailyMarkup({...baseDaily,archive:[
      {id:'old',date:'2026-09-21',holeId:'removed',version:1,title:'Removed title must stay hidden',available:false},
      {id:'older',date:'2026-09-20',holeId:'hello-cup',version:1,title:'Hello, Cup',available:true},
    ]});
    expect(markup).toContain('Take today’s putt');
    expect(markup).toContain('Hello, Cup course preview');
    expect(markup).toContain('Unavailable course');
    expect(markup).not.toContain('Removed title must stay hidden');
    expect(markup.match(/<button[^>]*disabled=""/g)).toHaveLength(1);
  });
});
