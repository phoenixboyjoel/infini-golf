import {Component,lazy,Suspense,useState,type ComponentProps,type ReactNode} from 'react';
import {rangeRetryUrl} from './range-route';

export default class RangeRouteBoundary extends Component<{children:ReactNode;onRetry:()=>void},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){
    if(!this.state.failed)return this.props.children;
    return <main className="empty-state" role="alert">
      <h1>Meadow Range could not open.</h1>
      <p>The range files may need a fresh download. Retrying does not clear your saved basket.</p>
      <button className="primary" onClick={this.props.onRetry}>Retry opening range</button>
      <a href="/">Back to the clubhouse</a>
    </main>;
  }
}

let AvailableRange=lazy(()=>import('./DrivingRange'));
let retrySequence=0;
type RangeProps=ComponentProps<(typeof import('./DrivingRange'))['default']>;

export function RangeRoute(props:RangeProps){
 const [Range,setRange]=useState(()=>AvailableRange),[revision,setRevision]=useState(0);
 const retry=()=>{
  const preloads=[...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]')].map(link=>link.href);
  const url=rangeRetryUrl(preloads,location.origin,Date.now().toString(36)+'-'+(++retrySequence));
  if(!url){location.reload();return;}
  // WebKit can retain a failed module across document reloads. A new URL also needs a new React.lazy.
  setRange(()=>lazy(async()=>{
   const module=await import(/* @vite-ignore */ url) as typeof import('./DrivingRange');
   AvailableRange=lazy(()=>Promise.resolve(module));
   return module;
  }));
  setRevision(value=>value+1);
 };
 return <RangeRouteBoundary key={revision} onRetry={retry}><Suspense fallback={<p className="loading">Opening Meadow Range…</p>}><Range {...props}/></Suspense></RangeRouteBoundary>;
}
