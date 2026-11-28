/** A presentation clock: pause/background time never becomes an animation jump. */
export function createAnimationClock(){
  let previous:number|undefined,wasActive=false,seconds=0;
  return {step(now:number,active:boolean){
    if(Number.isFinite(now)){
      if(active&&wasActive&&previous!==undefined)seconds+=Math.max(0,Math.min(.1,(now-previous)/1000));
      previous=now;
    }
    wasActive=active;
    return seconds;
  }};
}
