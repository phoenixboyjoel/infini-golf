import {z} from 'zod';

/** Original studio art; visual props never participate in ball physics. Sizes are metres. */
export const SCENERY_ASSETS = [
  {id:'tea-cottage',name:'Tea cottage',width:2.4,depth:1.85,height:2.3,description:'A tiny tearoom with a shingled roof and flower boxes.'},
  {id:'garden-gazebo',name:'Garden gazebo',width:2.4,depth:2.4,height:2.6,description:'A shady pavilion with a mint roof and little benches.'},
  {id:'flower-cart',name:'Flower cart',width:1.9,depth:1.05,height:1.65,description:'A wooden handcart spilling over with flowers.'},
  {id:'wishing-well',name:'Wishing well',width:1.5,depth:1.35,height:1.95,description:'A mossy stone well, a winding handle and a tiny bucket.'},
  {id:'lily-pond',name:'Lily pond',width:2,depth:1.45,height:.38,description:'A still garden pond with lily pads and a resident frog.'},
  {id:'picnic-nook',name:'Picnic nook',width:2.15,depth:1.75,height:1.05,description:'A slatted picnic table set for a quiet cup of tea.'},
  {id:'lantern-post',name:'Lantern post',width:.65,depth:.65,height:2,description:'A warm little lantern on a curled garden post.'},
  {id:'lavender-planter',name:'Lavender planter',width:1.4,depth:.7,height:1,description:'A cream planter full of lavender and soft green leaves.'},
  {id:'mushroom-grove',name:'Mushroom grove',width:1,depth:.9,height:.85,description:'Three speckled toadstools among mossy stones.'},
  {id:'birdhouse',name:'Birdhouse',width:.85,depth:.85,height:1.8,description:'A coral-roofed birdhouse with a tiny feathered visitor.'},
  {id:'bunny-topiary',name:'Bunny topiary',width:1,depth:.85,height:1.3,description:'A clipped garden bunny in a round stone pot.'},
  {id:'stone-arch',name:'Stone arch',width:2,depth:.7,height:2.3,description:'An ivy-covered arch to frame a garden corner.'},
] as const;
export type SceneryAssetId = typeof SCENERY_ASSETS[number]['id'];
export const SCENERY_IDS = SCENERY_ASSETS.map(asset=>asset.id) as [SceneryAssetId,...SceneryAssetId[]];
export const sceneryPlacementSchema = z.object({
  id:z.string().min(1).max(80),assetId:z.enum(SCENERY_IDS),
  x:z.number().finite().min(-6).max(70),y:z.number().finite().min(-6).max(70),
  rotation:z.number().int().min(0).max(359),scale:z.number().finite().min(.5).max(1.5),
}).strict();
export type SceneryPlacement = z.infer<typeof sceneryPlacementSchema>;
type SceneryBoard = {width:number;height:number;surfaces:readonly {x:number;y:number}[];scenery?:readonly SceneryPlacement[]};
export function sceneryFootprint(p:SceneryPlacement) {
  const asset=SCENERY_ASSETS.find(a=>a.id===p.assetId)!;
  const radians=p.rotation*Math.PI/180,c=Math.abs(Math.cos(radians)),s=Math.abs(Math.sin(radians));
  const halfX=(asset.width*c+asset.depth*s)*p.scale/2,halfY=(asset.width*s+asset.depth*c)*p.scale/2;
  return {minX:p.x-halfX,maxX:p.x+halfX,minY:p.y-halfY,maxY:p.y+halfY};
}
/** Conservative rotated bounds keep decorative geometry clear of every playable floor. */
export function sceneryPlacementIssue(hole:SceneryBoard,p:SceneryPlacement,ignoreId?:string):string|undefined {
  const checked=sceneryPlacementSchema.safeParse(p);
  if(!checked.success)return 'Choose a valid scenery piece, size and position.';
  const b=sceneryFootprint(p);
  if(b.minX< -6||b.minY< -6||b.maxX>hole.width+6||b.maxY>hole.height+6)return 'Keep scenery within six tiles of the course.';
  if(hole.surfaces.some(cell=>b.minX<cell.x+1+.35&&b.maxX>cell.x-.35&&b.minY<cell.y+1+.35&&b.maxY>cell.y-.35))return 'Place scenery beside the green. Leave the playing surface clear.';
  if(hole.scenery?.some(other=>{if(other.id===ignoreId)return false;const a=sceneryFootprint(other);return b.minX<a.maxX+.1&&b.maxX>a.minX-.1&&b.minY<a.maxY+.1&&b.maxY>a.minY-.1;}))return 'Leave a little space between scenery pieces.';
  return undefined;
}
