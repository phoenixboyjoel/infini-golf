import {describe,expect,it} from 'vitest';
import {starterHole} from '@infini-golf/content';
import {canonicalString} from '@infini-golf/shared';
import {recoverySelection,type EditorRecovery} from '../apps/web/src/editor-storage';
import {putScenery,suggestScenery} from '../apps/web/src/scenery-editor';

describe('local editor selection recovery',()=>{
 const original=starterHole(),placement=suggestScenery(original,'tea-cottage','local-cottage'),hole=putScenery(original,placement);
 const local:EditorRecovery={hole,savedKey:'saved',selectedSceneryId:placement.id,topDown:false,recent:[],favorites:[],at:'2026-09-29T12:00:00Z'};
 it('recovers the selected decoration from a serialized local record without changing course data',()=>{
  const before=canonicalString(hole),reopened=JSON.parse(JSON.stringify(local)) as EditorRecovery;
  expect(recoverySelection(reopened,reopened.hole)).toEqual({selectedId:undefined,selectedSceneryId:placement.id});
  expect(canonicalString(hole)).toBe(before);
  expect(hole).not.toHaveProperty('selectedSceneryId');
 });
 it('drops a selection removed by a newer server draft even if it remains in local recovery',()=>{
  expect(recoverySelection(local,original)).toEqual({selectedId:undefined,selectedSceneryId:undefined});
  expect(local.selectedSceneryId).toBe(placement.id);
 });
 it('keeps old recovery records compatible and restores only existing mechanical parts',()=>{
  const legacy={selectedId:original.objects[0].id};
  expect(recoverySelection(legacy,original)).toEqual({...legacy,selectedSceneryId:undefined});
  expect(recoverySelection({selectedId:'removed'},original)).toEqual({selectedId:undefined,selectedSceneryId:undefined});
  expect(recoverySelection({},original)).toEqual({selectedId:undefined,selectedSceneryId:undefined});
 });
 it('never selects both kinds and does not mistake a part ID for a decoration',()=>{
  expect(recoverySelection({...local,selectedId:hole.objects[0].id},hole)).toEqual({selectedId:undefined,selectedSceneryId:placement.id});
  expect(recoverySelection({selectedSceneryId:hole.objects[0].id},hole)).toEqual({selectedId:undefined,selectedSceneryId:undefined});
 });
});
