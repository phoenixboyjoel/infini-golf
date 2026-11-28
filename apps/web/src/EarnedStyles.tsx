import {useEffect,useState} from 'react';
import {ArrowRight,Check,Gem,Paintbrush,RefreshCw} from 'lucide-react';
import {PARTS} from '@infini-golf/content';
import type {Edition,PartId} from '@infini-golf/shared';
import {api} from './api';
import './earned-styles.css';

export type EarnedStyle={id:string;name:string;partId:PartId;campaignId:string;sourceHoleId:string;assetUrl:string|null;attribution:string;sourceRemoved?:boolean;alternativeUnlock?:string};
export type StyleCampaign={id:string;name:string;state:string;sampleBrand:boolean;holes:{holeId:string;version:number}[];rewardStyleIds:string[];progress:{completed:number;total:number;parQualified:boolean};series:{id:string;cap:number;issued:number;remaining:number}|null;ownedStyleIds:string[];edition:Edition|null;startsAt?:string|null;endsAt?:string|null};
export function campaignAvailability(c:StyleCampaign,now=Date.now()){
 if(c.state==='suspended')return {open:false,label:'Campaign suspended'};
 if(c.state==='ended'||(c.endsAt&&Date.parse(c.endsAt)<now))return {open:false,label:'Campaign ended'};
 if(c.state==='scheduled'||(c.startsAt&&Date.parse(c.startsAt)>now))return {open:false,label:'Campaign opens '+(c.startsAt?new Date(c.startsAt).toLocaleDateString():'later')};
 return c.state==='live'?{open:true,label:'Rewards available'}:{open:false,label:'Campaign awaiting launch'};
}

// Imported pieces use the approved asset's own projected geometry. Sample styles
// are drawn as their actual mechanic, so collection cards remain light on mobile.
export function StylePreview({style}:{style:EarnedStyle}){
 const [failed,setFailed]=useState(false);useEffect(()=>setFailed(false),[style.assetUrl]);
 if(style.assetUrl&&!failed)return <img className="earned-style-art" src={style.assetUrl.replace(/\/mesh\.glb$/,'/preview.svg')} alt={`${style.name}, approved mesh preview`} loading="lazy" onError={()=>setFailed(true)}/>;
 const moss=style.id.startsWith('moss-'),stone=moss?'#b5bfaa':'#eee0bf',accent=moss?'#72936b':'#ee886d';
 return <svg className="earned-style-art" viewBox="0 0 220 140" role="img" aria-label={`${style.name}, ${style.partId} ${style.assetUrl?'mechanic preview; asset preview unavailable':'preview'}`}>
  <ellipse cx="110" cy="113" rx="76" ry="12" fill="#264b3215"/>
  {style.partId==='bumper'?<g><ellipse cx="110" cy="91" rx="48" ry="20" fill="#254c40"/><path d="M62 72v17c0 27 96 27 96 0V72" fill={accent}/><ellipse cx="110" cy="73" rx="48" ry="25" fill={stone}/>{Array.from({length:12},(_,i)=>{const a=i*Math.PI/6;return <path key={i} d={`M${110+Math.cos(a)*42} ${73+Math.sin(a)*21}l0 8`} stroke={accent} strokeWidth="5"/>;})}<ellipse cx="110" cy="71" rx="29" ry="15" fill={accent}/><path d="m99 70 8 6 15-12" stroke="#fff5d8" strokeWidth="4" fill="none" strokeLinecap="round"/></g>
  :style.partId==='gate'?<g><path d="M45 50h14v56H45zM159 38h14v57h-14z" fill={stone}/><path d="m54 65 107-12v29L54 94z" fill={accent}/><path d="m54 61 107-12v7L54 68z" fill="#e6e5cc"/><path d="m40 49 10-5 15 1-9 6zM154 37l10-5 15 1-9 6z" fill="#edf0df"/><path d="M78 73v12m19-14v12m19-14v12m19-14v12" stroke={stone} strokeWidth="3"/></g>
  :style.partId==='wedge'?<g><path d="m59 96 117-15-69-41z" fill={accent}/><path d="m59 96 117-15v15L59 111z" fill="#c96c55"/><path d="m59 96 48-56v15l-48 56z" fill={stone}/></g>
  :<g><path d="m38 82 137-29 11 10-137 31z" fill="#e5e8d7"/><path d="m49 94 137-31v25L49 119z" fill={stone}/><path d="m38 82 11 12v25l-11-12z" fill="#7e9277"/><path d="m62 99 111-25" stroke={accent} strokeWidth="4"/>{moss&&<path d="m72 90 13-3m45-10 18-4" stroke="#6e956b" strokeWidth="6" strokeLinecap="round"/>}</g>}
 </svg>;
}

type Props={profileId:string;refreshKey?:string|number;onInspect:(styleId:string)=>void;onBuild:(partId:PartId,styleId:string)=>void;onExplore?:()=>void};
export default function EarnedStyles({profileId,refreshKey,onInspect,onBuild,onExplore}:Props){
 const [styles,setStyles]=useState<EarnedStyle[]>([]),[campaigns,setCampaigns]=useState<StyleCampaign[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0),[campaignError,setCampaignError]=useState(false);
 useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');setCampaignError(false);setStyles([]);setCampaigns([]);void(async()=>{
  const [ss,cs]=await Promise.allSettled([api<{styles:EarnedStyle[];ownedIds:string[]}>('/styles',{signal:controller.signal}),api<StyleCampaign[]>('/campaigns',{signal:controller.signal})]);
  if(controller.signal.aborted)return;
  if(ss.status==='fulfilled'){const owned=new Set(ss.value.ownedIds);setStyles(ss.value.styles.filter(s=>owned.has(s.id)));}else setError(ss.reason instanceof Error?ss.reason.message:'Your earned styles could not load.');
  if(cs.status==='fulfilled')setCampaigns(cs.value);else setCampaignError(true);setLoading(false);
 })();return()=>controller.abort();},[profileId,refreshKey,retry]);
 return <section className="earned-styles" aria-labelledby="earned-styles-title">
  <div className="earned-styles-heading"><div><p className="eyebrow">BROUGHT HOME FROM A ROUND</p><h2 id="earned-styles-title">Your earned build styles</h2><p>Keep the look. Build with the same familiar golf mechanics.</p></div><button className="icon-button" aria-label="Refresh earned styles" title="Refresh earned styles" onClick={()=>setRetry(n=>n+1)} disabled={loading}><RefreshCw size={18}/></button></div>
  {loading?<p role="status">Opening your collection…</p>:error?<div className="earned-styles-message" role="alert"><p>{error}</p><button onClick={()=>setRetry(n=>n+1)}>Try again</button></div>:styles.length?<>
   {campaignError&&<p className="muted">Your styles are loaded. Campaign availability could not be refreshed.</p>}
   <div className="earned-styles-grid">{styles.map(style=>{const c=campaigns.find(c=>c.id===style.campaignId),availability=c?campaignAvailability(c):null,part=PARTS.find(p=>p.id===style.partId);return <article className="earned-style-card" key={style.id}>
    <div className={'earned-style-display '+(style.id.startsWith('moss-')?'moss':'')}><StylePreview style={style}/><span className="earned-style-owned"><Check size={12}/>Yours to build with</span></div>
    <div className="earned-style-body"><p className="eyebrow">{part?.name||style.partId} STYLE</p><h3>{style.name}</h3><p className="earned-style-attribution">{style.attribution}</p>
     {c&&<div className="earned-style-origin"><strong>{c.name}</strong><span>{c.progress.completed} of {c.progress.total} holes cleared · {availability?.label}</span>{c.series&&<span><Gem size={12}/>Campaign editions: {c.series.remaining} of {c.series.cap} remain{availability?.open?'':' · Claims closed'}</span>}</div>}
     <div className="earned-style-actions"><button onClick={()=>onBuild(style.partId,style.id)}><Paintbrush size={15}/>Build with this style</button><button className="text-button" onClick={()=>onInspect(style.id)}>Its origin & story<ArrowRight size={15}/></button></div>
    </div>
   </article>;})}</div>
  </>:<div className="earned-styles-message"><Paintbrush size={28}/><h3>Bring a piece of a course home.</h3><p>Complete a campaign to earn its reusable build styles. They will appear here when unlocked.</p>{onExplore&&<button onClick={onExplore}>Explore campaign courses<ArrowRight size={16}/></button>}</div>}
 </section>;
}
