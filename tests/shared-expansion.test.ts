import {expect,it} from 'vitest';
import {HOLES} from '@infini-golf/content';
import {validateHole} from '@infini-golf/shared';

it('validates the actual floor-following ramp summit as well as an explicit base height',()=>{
 const hole=structuredClone(HOLES.find(h=>h.id==='uphill-garden')!);
 const ramp=hole.objects.find(p=>p.partId==='ramp')!;
 delete ramp.elevation;ramp.config.rise=2;
 hole.surfaces.find(s=>s.x===Math.floor(ramp.x)&&s.y===Math.floor(ramp.y))!.elevation=7;
 expect(validateHole(hole).errors).toContain('Ramp must end at height 8 or below.');
 ramp.elevation=6;expect(validateHole(hole).errors).toEqual([]);
 ramp.elevation=7;expect(validateHole(hole).errors).toContain('Ramp must end at height 8 or below.');
});
