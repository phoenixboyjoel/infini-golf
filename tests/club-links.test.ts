import {describe,expect,it} from 'vitest';
import {parseClubMessage} from '../apps/web/src/club-links';

describe('public Club course links',()=>{
 it('preserves the exact text, whitespace and punctuation while linking only compact public codes',()=>{
  const text='A lovely green: (https://infini.golf/4h32zma/).\nTry “infini.golf/TNACJCY”!';
  const parts=parseClubMessage(text);
  expect(parts.map(part=>part.text).join('')).toBe(text);
  expect(parts.filter(part=>part.href)).toEqual([
   {text:'https://infini.golf/4h32zma/',href:'/4H32ZMA',code:'4H32ZMA'},
   {text:'infini.golf/TNACJCY',href:'/TNACJCY',code:'TNACJCY'},
  ]);
 });
 it('normalizes owned aliases and the current preview into local paths without changing the code',()=>{
  const preview='https://infinigolf-example-joel-zacharys-projects.vercel.app';
  for(const host of ['https://www.infini.golf','https://infinigolf.vercel.app',preview]){
   expect(parseClubMessage(host+'/4H32ZMA',preview)[0].href).toBe('/4H32ZMA');
  }
  expect(parseClubMessage('http://127.0.0.1:3100/4H32ZMA','http://127.0.0.1:3100')[0].href).toBe('/4H32ZMA');
 });
 it('supports public Daily dates and range invitations without personal state',()=>{
  expect(parseClubMessage('https://infini.golf/range/')[0]).toEqual({text:'https://infini.golf/range/',href:'/range',label:'Meadow Range'});
  expect(parseClubMessage('https://infini.golf/daily?date=2026-09-24')[0]).toEqual({text:'https://infini.golf/daily?date=2026-09-24',href:'/daily?date=2026-09-24',label:'Daily Course for 2026-09-24'});
 });
 it.each([
  'https://infini.golf.evil.example/4H32ZMA',
  'https://infini.golf@evil.example/4H32ZMA',
  'https://evil.example@infini.golf/4H32ZMA',
  'javascript:https://infini.golf/4H32ZMA',
  'https://evil.example/?next=https://infini.golf/4H32ZMA',
  'https://infini.golf:444/4H32ZMA',
  'http://infini.golf/4H32ZMA',
  'https://infini.golf/admin/club',
  'https://infini.golf/4H32ZMA?run=private',
  'https://infini.golf/4H32ZMA#stage=2',
  'https://infini.golf/hello',
  'https://infini.golf/4H32ZM0',
  'https://infini.golf/%34H32ZMA',
  '<img src=https://infini.golf/4H32ZMA>',
  'person@infini.golf/4H32ZMA',
  'https://infinigolf-someone.vercel.app/4H32ZMA',
  'https://infini.golf/daily?date=2026-09-24&run=private',
  'https://infini.golf/daily?date=2026-02-31',
  'https://infini.golf/daily?date=2026-09-24&date=2026-09-25',
  'https://infini.golf/range?score=999999',
 ])('leaves unsafe, non-course and private-looking text noninteractive: %s',text=>{
  expect(parseClubMessage(text)).toEqual([{text}]);
 });
 it('does not mistake ordinary words, numeric text or bare email text for a course',()=>{
  const text='A PERFECT putt, score 2345678. Write someone@example.test. <script>alert(1)</script>';
  expect(parseClubMessage(text)).toEqual([{text}]);
  expect(parseClubMessage('')).toEqual([]);
 });
});
