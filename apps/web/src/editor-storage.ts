import {openDB} from 'idb';
import type {Draft, HoleSnapshot, PartId} from '@infini-golf/shared';

export type EditorRecovery = {hole: HoleSnapshot; draft?: Draft; savedKey: string; selectedId?: string; selectedSceneryId?: string; topDown: boolean; recent: PartId[]; favorites: PartId[]; at: string};
// Selection is local UI state. A server refresh may have removed the selected
// item, and older recovery records have no scenery selection at all.
export function recoverySelection(value: Pick<EditorRecovery,'selectedId'|'selectedSceneryId'>, hole: HoleSnapshot) {
 const selectedSceneryId=hole.scenery?.some(item=>item.id===value.selectedSceneryId)?value.selectedSceneryId:undefined;
 const selectedId=!selectedSceneryId&&hole.objects.some(item=>item.id===value.selectedId)?value.selectedId:undefined;
 return {selectedId,selectedSceneryId};
}
const database = () => openDB('create-golf-builder-v1', 1, {upgrade(db) {db.createObjectStore('recovery');}});
export async function writeRecovery(profileId: string, value: EditorRecovery) {const db = await database(); await db.put('recovery', value, profileId); db.close();}
export async function readRecovery(profileId: string): Promise<EditorRecovery | undefined> {const db = await database(); const value = await db.get('recovery', profileId); db.close(); return value;}
export async function writeConflict(profileId: string, value: EditorRecovery) {const db = await database(); await db.put('recovery', value, `${profileId}:conflict:${Date.now()}`); db.close();}
