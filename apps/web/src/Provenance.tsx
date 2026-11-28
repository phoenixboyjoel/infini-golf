import {useEffect,useState} from 'react';
import {ArrowRight,Gem} from 'lucide-react';
import {PARTS} from '@infini-golf/content';
import type {Edition,HoleSnapshot} from '@infini-golf/shared';
import {api} from './api';
import {Modal} from './components';
import {StylePreview,campaignAvailability,type EarnedStyle,type StyleCampaign} from './EarnedStyles';

type Story={style:EarnedStyle;edition?:Edition;campaign?:StyleCampaign;campaignUnavailable:boolean};
export default function Provenance({item,onClose,onPlay}:{item:{styleId?:string;editionId?:string};onClose:()=>void;onPlay:(h:HoleSnapshot)=>void}){
 const [data,setData]=useState<Story>(),[error,setError]=useState(''),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{const controller=new AbortController();setData(undefined);setError('');void(async()=>{try{
  const edition=item.editionId?await api<Edition>('/editions/'+encodeURIComponent(item.editionId),{signal:controller.signal}):undefined;
  const styleId=edition?.styleId||item.styleId;if(!styleId)throw Error('Choose a style to open its story.');
  const style=await api<EarnedStyle>('/styles/'+encodeURIComponent(styleId),{signal:controller.signal});let campaign:StyleCampaign|undefined,campaignUnavailable=false;
  try{campaign=await api<StyleCampaign>('/campaigns/'+encodeURIComponent(style.campaignId),{signal:controller.signal});}catch{campaignUnavailable=true;}
  if(!controller.signal.aborted)setData({style,edition,campaign,campaignUnavailable});
 }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'The story could not be loaded.');}})();return()=>controller.abort();},[item.styleId,item.editionId,retry]);
 const c=data?.campaign,style=data?.style,availability=c?campaignAvailability(c):null,offered=!!(c&&style&&c.rewardStyleIds.includes(style.id)),owned=!!(c&&style&&c.ownedStyleIds.includes(style.id)),origin=c?.holes.find(h=>h.holeId===style?.sourceHoleId);
 const part=PARTS.find(p=>p.id===style?.partId);
 async function openOrigin(){if(!style||busy)return;setBusy(true);setError('');try{onPlay(await api<HoleSnapshot>('/holes/'+encodeURIComponent(style.sourceHoleId)+(origin?'?v='+origin.version:'')));onClose();}catch(e){setError(e instanceof Error?e.message:'The origin could not be opened.');}finally{setBusy(false);}}
 return <Modal title={style?.name||'The story of a piece'} onClose={onClose}>
  {style&&<div className="provenance-hero"><StylePreview style={style}/><p className="eyebrow">{style.attribution}</p>{data?.edition&&<span className="serial"><Gem size={14}/> #{String(data.edition.serial).padStart(3,'0')} / {data.edition.cap}</span>}</div>}
  {error&&<p role="alert">{error}</p>}
  {data&&style?<>
   <dl className="detail-list"><dt>Mechanic</dt><dd>{part?.name||style.partId} · same physics as the ordinary part</dd><dt>Origin course</dt><dd>{style.sourceHoleId}{origin&&<> · version {origin.version}</>}</dd>
    <dt>How to earn</dt><dd>{c?offered?<>Complete {c.holes.length===1?'the campaign’s one hole':`all ${c.holes.length} campaign holes`} to unlock this reusable style. {owned?'Already yours to build with.':availability?.open?'Rewards are currently available.':'New rewards are currently unavailable.'}</>:<>This approved style is not currently offered as a campaign reward.</>:<>Campaign acquisition details are currently unavailable. The ordinary mechanic can still be earned through developer packs.</>}</dd>
    {c&&<><dt>Campaign</dt><dd>{c.name}{c.sampleBrand?' · Fictional sample brand':''}<br/>{availability?.label}. {c.progress.completed} of {c.progress.total} holes cleared by you.</dd></>}
    {c&&<><dt>Numbered editions</dt><dd>{c.series?<>{c.series.remaining} of {c.series.cap} campaign editions remain. {availability?.open?c.series.remaining>0?`Clear all ${c.holes.length} campaign ${c.holes.length===1?'hole':'holes'} at par or better to qualify. Claim from the campaign page.`:'This series has sold out. The reusable base reward is still earnable.':'New claims are closed. Existing editions remain with their owners.'}</>:<>This campaign has no numbered edition series.</>}</dd></>}
    {data.edition&&<><dt>Acquired by</dt><dd>{data.edition.ownerName}</dd><dt>Acquisition</dt><dd>{new Date(data.edition.acquiredAt).toLocaleString()}<br/>Course {data.edition.holeId} · version {data.edition.version}</dd></>}
   </dl>
   {style.sourceRemoved?<p className="provenance-note">The original course has been removed. {style.alternativeUnlock||'The ordinary mechanic remains available through developer packs and play/create levels.'}</p>:<div className="provenance-actions"><button className="primary" disabled={busy} onClick={()=>void openOrigin()}>{busy?'Opening origin…':'Follow this piece home'}<ArrowRight size={17}/></button></div>}
   {data.campaignUnavailable&&<p className="muted">Campaign details may be private or temporarily unavailable.{data.edition?' Edition details shown here are the original acquisition record.':''}</p>}
  </>:error?<button onClick={()=>setRetry(n=>n+1)}>Try again</button>:<p role="status">Opening its story…</p>}
 </Modal>;
}
