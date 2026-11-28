import {useEffect,useState} from 'react';
import {ArrowDown,ArrowLeft,ArrowRight,ArrowUp,Copy,Flower2,Plus,RotateCw,Search,Trash2,X} from 'lucide-react';
import {SCENERY_ASSETS,type SceneryAssetId,type SceneryPlacement} from '@infini-golf/shared';
import {sceneryName} from './scenery-editor';
import './scenery-editor.css';

const sizes=[.5,.75,1,1.25,1.5];
const sizeOptions=(value:number)=>sizes.includes(value)?sizes:[...sizes,value].sort((a,b)=>a-b);
const completeCoordinate=(value:string)=>value.trim()!==''&&Number.isFinite(Number(value));

export function SceneryTray({placement,count,onChoose,onReturnToCourse}:{placement?:SceneryPlacement;count:number;onChoose:(id:SceneryAssetId)=>void;onReturnToCourse:()=>void}){
 const [search,setSearch]=useState('');
 const assets=SCENERY_ASSETS.filter(asset=>(asset.name+' '+asset.description).toLowerCase().includes(search.toLowerCase()));
 return <section className="editor-scenery" aria-label="Scenery library">
  <div className="editor-panel-title"><div><h2>A garden around your green.</h2><p>{count} / 48 decorations · all yours to use</p></div><Flower2 size={24}/></div>
  <p className="editor-scenery-help">Choose a decoration, then place it beside the playing floor. Position and size controls sit just below the course.</p>
  <button className="editor-scenery-return" onClick={onReturnToCourse}><ArrowUp size={16}/>Return to course</button>
  <label className="editor-search"><Search size={17}/><input type="search" aria-label="Search scenery" placeholder="Find a decoration…" value={search} onChange={event=>setSearch(event.target.value)}/></label>
  <div className="editor-scenery-grid" role="region" aria-label="Scenery choices" tabIndex={0}>{assets.map(asset=><button key={asset.id} className={placement?.assetId===asset.id?'is-active':''} aria-label={`Choose ${asset.name}`} aria-pressed={placement?.assetId===asset.id} onClick={()=>onChoose(asset.id)}><img src={`/art/scenery/${asset.id}.png`} alt="" width={320} height={280} loading="lazy"/><strong>{asset.name}</strong><small>{asset.description}</small></button>)}</div>
  {!assets.length&&<p>No scenery matches that search.</p>}
 </section>;
}

export function SceneryPlacementControls({placement,count,onChange,onPlace,onReturnToCourse,issue,disabled=false}:{placement:SceneryPlacement;count:number;onChange:(changes:Partial<SceneryPlacement>)=>void;onPlace:()=>void;onReturnToCourse:()=>void;issue?:string;disabled?:boolean}){
 const [x,setX]=useState(String(placement.x)),[y,setY]=useState(String(placement.y));
 // Keep partial keyboard input local. Preserve valid spellings such as -0 and
 // -3.0 while the parent reflects the same numeric value back into the preview.
 useEffect(()=>{setX(current=>completeCoordinate(current)&&Number(current)===placement.x?current:String(placement.x));},[placement.id,placement.assetId,placement.x]);
 useEffect(()=>{setY(current=>completeCoordinate(current)&&Number(current)===placement.y?current:String(placement.y));},[placement.id,placement.assetId,placement.y]);
 const coordinatesComplete=completeCoordinate(x)&&completeCoordinate(y);
 const coordinateIssue=!coordinatesComplete?'Enter a complete X and Y position before placing.':issue;
 const changeCoordinate=(axis:'x'|'y',value:string)=>{if(axis==='x')setX(value);else setY(value);if(completeCoordinate(value))onChange({[axis]:Number(value)});};
 return <section className="editor-scenery-placement" aria-label="Scenery placement">
  <div className="editor-scenery-placement-heading"><h3>Placing {sceneryName(placement.assetId)}</h3><button className="editor-scenery-return" onClick={onReturnToCourse}><ArrowUp size={16}/>Return to course</button></div>
  <p>Tap a clear garden spot, or use the position below. Negative coordinates reach outside the board.</p>
  <div className="editor-scenery-fields"><label>X<input aria-label="Scenery placement X" type="number" min={-6} max={70} step=".25" value={x} disabled={disabled} aria-invalid={!completeCoordinate(x)} onChange={event=>changeCoordinate('x',event.target.value)}/></label><label>Y<input aria-label="Scenery placement Y" type="number" min={-6} max={70} step=".25" value={y} disabled={disabled} aria-invalid={!completeCoordinate(y)} onChange={event=>changeCoordinate('y',event.target.value)}/></label><label>Size<select aria-label="Scenery size" value={placement.scale} disabled={disabled} onChange={event=>onChange({scale:Number(event.target.value)})}>{sizeOptions(placement.scale).map(size=><option key={size} value={size}>{Math.round(size*100)}%</option>)}</select></label></div>
  <div className="editor-scenery-actions"><button disabled={disabled} onClick={()=>onChange({rotation:(placement.rotation+45)%360})}><RotateCw size={16}/>Rotate · {placement.rotation}°</button><button className="editor-scenery-place" onClick={()=>{if(coordinatesComplete)onPlace();}} disabled={disabled||!!coordinateIssue||count>=48}><Plus size={16}/>Place scenery</button></div>
  {coordinateIssue&&<p className="editor-scenery-issue" role="status">{coordinateIssue}</p>}
 </section>;
}

export function SceneryControls({placement,onMove,onScale,onRotate,onDuplicate,onDelete,onDone,disabled=false}:{placement:SceneryPlacement;onMove:(x:number,y:number)=>void;onScale:(scale:number)=>void;onRotate:()=>void;onDuplicate:()=>void;onDelete:()=>void;onDone:()=>void;disabled?:boolean}){
 const [x,setX]=useState(String(placement.x)),[y,setY]=useState(String(placement.y));
 useEffect(()=>{setX(String(placement.x));setY(String(placement.y));},[placement.id,placement.x,placement.y]);
 const valid=completeCoordinate(x)&&completeCoordinate(y);
 return <section className="editor-selection editor-scenery-selection" aria-label="Selected scenery controls">
  <div className="editor-selected-name"><Flower2 size={21}/><div><strong>{sceneryName(placement.assetId)}</strong><small>Garden decoration · {placement.rotation}° · {Math.round(placement.scale*100)}%</small></div></div>
  <div className="editor-selection-actions"><button disabled={disabled} onClick={onRotate} aria-label="Rotate selected scenery"><RotateCw size={18}/><span>Rotate</span></button><button disabled={disabled} onClick={onDuplicate} aria-label="Duplicate selected scenery"><Copy size={18}/></button><button disabled={disabled} onClick={onDelete} aria-label="Delete selected scenery"><Trash2 size={18}/></button><button onClick={onDone} aria-label="Deselect scenery"><X size={18}/></button></div>
  <div className="editor-scenery-nudges" role="group" aria-label="Move scenery a quarter tile">
   <button disabled={disabled} aria-label="Move scenery left a quarter tile" onClick={()=>onMove(placement.x-.25,placement.y)}><ArrowLeft size={17}/>Left</button>
   <button disabled={disabled} aria-label="Move scenery up a quarter tile" onClick={()=>onMove(placement.x,placement.y-.25)}><ArrowUp size={17}/>Up</button>
   <button disabled={disabled} aria-label="Move scenery down a quarter tile" onClick={()=>onMove(placement.x,placement.y+.25)}><ArrowDown size={17}/>Down</button>
   <button disabled={disabled} aria-label="Move scenery right a quarter tile" onClick={()=>onMove(placement.x+.25,placement.y)}><ArrowRight size={17}/>Right</button>
  </div>
  <div className="editor-scenery-position"><div className="editor-scenery-fields"><label>X<input aria-label="Selected scenery X" type="number" min={-6} max={70} step=".25" value={x} disabled={disabled} onChange={event=>setX(event.target.value)}/></label><label>Y<input aria-label="Selected scenery Y" type="number" min={-6} max={70} step=".25" value={y} disabled={disabled} onChange={event=>setY(event.target.value)}/></label><label>Size<select aria-label="Selected scenery size" value={placement.scale} disabled={disabled} onChange={event=>onScale(Number(event.target.value))}>{sizeOptions(placement.scale).map(size=><option key={size} value={size}>{Math.round(size*100)}%</option>)}</select></label></div><button disabled={disabled||!valid} onClick={()=>onMove(Number(x),Number(y))}>Apply scenery position</button><small>Move buttons follow the course’s X/Y grid, a quarter tile per tap. Drag to move · R rotates. Decorative pieces do not stop the ball.</small></div>
 </section>;
}
