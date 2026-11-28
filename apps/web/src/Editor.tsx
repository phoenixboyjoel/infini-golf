import ShareDialog,{type ShareTarget} from './ShareDialog';
import {useEffect, useMemo, useRef, useState, type CSSProperties, type ChangeEvent} from 'react';
import {ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Cat, Check, CheckCircle2, ChevronDown, Circle, CircleDot, Copy, Download, Eraser, Flag, FolderOpen, Grid3X3, Info, Layers, Link, List, LoaderCircle, LockKeyhole, Maximize2, Mountain, MousePointer2, Paintbrush, Play, Plus, Redo2, RotateCcw, RotateCw, Save, Search, Settings2, Sparkles, Square, Star, Target, Trash2, Triangle, Undo2, Upload, Waves, Wind, X, Zap} from 'lucide-react';
import {PARTS, starterHole} from '@infini-golf/content';
import {canonicalString, validateHole, type Draft, type HoleSnapshot, type PartDefinition, type PartId, type PlacedPart, type Profile, type SceneryAssetId, type SceneryPlacement} from '@infini-golf/shared';
import CourseScene from './CourseScene';
import {api} from './api';
import {sourceCreatorDisplayName} from './branding';
import {authorWarnings, clampElevation, contentKey, GROUND, makeBoard, partElevation, paintStroke, placementFeedback, placementTemplate, pushHistory, readImport, redoHistory, removeObject, resizeBoard, snap, stamp, undoHistory, upgradeForEditing, type History, type PlacementFeedback} from './editor-model';
import {readRecovery, writeConflict, writeRecovery, recoverySelection, type EditorRecovery} from './editor-storage';
import {SceneryTray,SceneryControls,SceneryPlacementControls} from './SceneryTray';
import {sceneryName,sceneryFeedback,suggestScenery,putScenery,removeScenery,requireSceneryClear} from './scenery-editor';
import './editor.css';

type Props = {profile: Profile; onProfile: (p: Profile) => void; onTest: (draft: Draft) => void; onPublished: (hole: HoleSnapshot) => void; onClose: () => void; initialDraft?: Draft; initialPart?: PartId; initialStyle?: string};
type BuildStyle = {id: string; name: string; partId: PartId; campaignId: string; sourceHoleId: string; assetUrl: string | null; attribution: string};
type Course = {id: string; version: number; title: string; description: string; holes: {holeId: string; version: number; title: string; par: number}[]; par: number; url?: string};
type Tool = 'select' | 'place' | 'erase';
const uuid = () => crypto.randomUUID();
const partName = (id: PartId) => PARTS.find(p => p.id === id)?.name || id;
const coordinate = (n: number) => Number(n.toFixed(2));
const cleanError = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong. Your draft is still here.';
const categories = ['All', 'Ground', 'Rails', 'Obstacles', 'Logic', 'Style'] as const;
const swatches = {fairway: '#73b76a', sand: '#e5c88e', ice: '#a0dfde', rough: '#3c8158', water: '#72c5dd'};

function PartIcon({id, size = 24}: {id: PartId; size?: number}) {
  const Icon = id === 'cat' ? Cat : id === 'ramp' ? Mountain : id === 'loop' ? Circle : id === 'windmill' ? Wind : id === 'tee' ? CircleDot : id === 'cup' ? Flag : ['fairway', 'rough', 'sand', 'ice'].includes(id) ? Grid3X3 : ['water','waterfall'].includes(id) ? Waves : id === 'rail' ? Square : id === 'diagonal' || id === 'wedge' || id === 'corner' ? Triangle : id === 'boost' ? Zap : id === 'fan' ? Wind : id === 'portal' ? Circle : id === 'gate' || id === 'switch' ? Link : id === 'spinner' || id === 'swing' ? RotateCw : id === 'conveyor' ? ArrowRight : CircleDot;
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true"/>;
}
function MiniMap({hole}: {hole: HoleSnapshot}) {
  return <svg className="editor-minimap" viewBox={`0 0 ${hole.width} ${hole.height}`} role="img" aria-label={`Preview of ${hole.title}`}>
    <rect width={hole.width} height={hole.height} fill="#e5e9df" rx=".8"/>
    {hole.surfaces.map(s => <rect key={`${s.x},${s.y}`} x={s.x} y={s.y} width="1" height="1" fill={swatches[s.kind]}/>)}
    {hole.objects.map(p => p.partId === 'rail' ? <rect key={p.id} x={p.x-(p.config.length || 1)/2} y={p.y-.13} width={p.config.length || 1} height=".26" fill="#f7edcf" transform={`rotate(${p.rotation} ${p.x} ${p.y})`}/> : <circle key={p.id} cx={p.x} cy={p.y} r={p.partId === 'cup' ? .3 : .22} fill={p.partId === 'tee' ? '#fff' : p.partId === 'cup' ? '#18342f' : '#ee765f'}/>)}
  </svg>;
}

export default function Editor({profile, onProfile, onTest, onPublished, onClose, initialDraft, initialPart, initialStyle}: Props) {
  const [shareTarget,setShareTarget] = useState<ShareTarget>();
  const initial = useRef<HoleSnapshot>(initialDraft?.hole || {...starterHole(), id: `local-${uuid()}`, title: 'My little masterpiece', creatorId: profile.id, creatorName: profile.name, rewardPartIds: []});
  const [history, setHistory] = useState<History>({past: [], present: initial.current, future: []});
  const historyRef = useRef(history);
  const hole = history.present;
  const sceneIdentity = useRef(initial.current.id);
  const sceneKey = useMemo(() => canonicalString({width:hole.width,height:hole.height,surfaces:hole.surfaces,objects:hole.objects,scenery:hole.scenery,theme:hole.theme,physicsVersion:hole.physicsVersion}), [hole.width,hole.height,hole.surfaces,hole.objects,hole.scenery,hole.theme,hole.physicsVersion]);
  // Save acknowledgements and title edits do not interrupt an in-progress canvas gesture.
  const sceneHole = useMemo(() => ({...hole,id:sceneIdentity.current}), [sceneKey]);
  const [draft, setDraft] = useState<Draft | undefined>(initialDraft);
  const draftRef = useRef(draft);
  const [savedKey, setSavedKey] = useState(initialDraft ? contentKey(initialDraft.hole) : '');
  const savedKeyRef = useRef(savedKey);
  const [ready, setReady] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'local' | 'error'>('local');
  const [storageWarning, setStorageWarning] = useState('');
  const [message, setMessage] = useState('Start with something fun. Pick a part, then tap the green.');
  const [error, setError] = useState('');
  const [tool, setTool] = useState<Tool>(initialPart && !initialDraft ? 'place' : 'select');
  const [part, setPart] = useState<PartId>(initialPart || 'bumper');
  const [selectedId, setSelectedId] = useState<string>();
  const [selectedSceneryId,setSelectedSceneryId]=useState<string>();
  const selectionRef=useRef({selectedId,selectedSceneryId});
  selectionRef.current={selectedId,selectedSceneryId};
  const [sceneryPreview,setSceneryPreview]=useState<SceneryPlacement>();
  const [category, setCategory] = useState<typeof categories[number]>(initialStyle ? 'Style' : 'All');
  const [styles, setStyles] = useState<BuildStyle[]>([]), [ownedStyles, setOwnedStyles] = useState<string[]>([]);
  const [styleLoaded, setStyleLoaded] = useState(false), [partStyle, setPartStyle] = useState<string | undefined>(initialStyle);
  const [search, setSearch] = useState('');
  const [tray, setTray] = useState<'parts' | 'scenery' | 'objects' | 'settings'>('parts');
  const [topDown, setTopDown] = useState(false);
  const [viewRotation, setViewRotation] = useState(0);
  const [buildElevation, setBuildElevation] = useState(0);
  const [centerToken, setCenterToken] = useState(0);
  const [placementRotation, setPlacementRotation] = useState(0);
  const [copyPart, setCopyPart] = useState<PlacedPart>();
  const [placementHint, setPlacementHint] = useState<PlacementFeedback>();
  const [fineTune, setFineTune] = useState(false);
  const boardElement = useRef<HTMLDivElement>(null);
  const [recent, setRecent] = useState<PartId[]>([]);
  const [favorites, setFavorites] = useState<PartId[]>([]);
  const [filter, setFilter] = useState<'all' | 'owned' | 'favorites' | 'recent'>('all');
  const [preview, setPreview] = useState<PartDefinition>();
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const conflictRef = useRef(false);
  const saveFlight = useRef<Promise<Draft> | null>(null);
  const [position, setPosition] = useState({x: 5.5, y: 5.5});
  const [boardSize, setBoardSize] = useState({width: hole.width, height: hole.height});
  const [preset, setPreset] = useState<'closed' | 'open' | 'elbow'>('closed');
  const [savedDrafts, setSavedDrafts] = useState<Draft[] | null>(null);
  const [coursePanel, setCoursePanel] = useState(false), [ownHoles, setOwnHoles] = useState<HoleSnapshot[]>([]), [courses, setCourses] = useState<Course[]>([]);
  const [courseTitle, setCourseTitle] = useState('My little course'), [courseDescription, setCourseDescription] = useState('');
  const [courseParts, setCourseParts] = useState<Course['holes']>([]), [courseEdit, setCourseEdit] = useState<Course>(), [courseResult, setCourseResult] = useState<Course>();
  const [courseBusy, setCourseBusy] = useState(false), [courseError, setCourseError] = useState('');
  const [published, setPublished] = useState<{hole: HoleSnapshot; url: string}>();
  const controlsDisabled = busy || !ready || !!published;
  const [copyNotice, setCopyNotice] = useState('');
  const publishedDialog = useRef<HTMLElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  const currentKey = useMemo(() => contentKey(hole), [hole]);
  const dirty = currentKey !== savedKey;
  const owned = useMemo(() => profile.entitlements.map(e => e.partId), [profile.entitlements]);
  const selected = hole.objects.find(p => p.id === selectedId);
  const selectedScenery=hole.scenery?.find(p=>p.id===selectedSceneryId);
  const sceneryPlacement=tool==='place'?sceneryPreview:undefined;
  const sceneryIssue=sceneryPlacement ? sceneryFeedback(hole,sceneryPlacement) : undefined;
  const canRotatePart = tool === 'place' ? !!sceneryPlacement || !GROUND.has(part) && owned.includes(part) : tool === 'select' && !!(selected||selectedScenery);
  const rotateHint = canRotatePart ? `Rotate ${tool === 'place' ? 'placement preview' : 'selected part'} 45° · R` : tool === 'place' && GROUND.has(part) ? 'Ground paint has no rotation. Choose a part or select a placed object.' : 'Choose a part or select a placed object to rotate it.';
  const activePlacementHint = tool !== 'select' || selected || selectedScenery ? placementHint || sceneryIssue : undefined;
  const checked = useMemo(() => validateHole(hole, owned, profile.editions.map(e => e.id)), [hole, owned, profile.editions]);
  const errors = [...checked.errors, ...(styleLoaded && hole.objects.some(p => p.styleId && !ownedStyles.includes(p.styleId)) ? ['Replace unowned brand styles in the selected part’s Style menu, or play their source to earn them.'] : [])];
  const warnings = useMemo(() => authorWarnings(hole), [hole]);
  const cleared = !!draft?.proofHash && !dirty;
  const placement = {...(copyPart || placementTemplate(part, buildElevation, placementRotation)), x: position.x, y: position.y, ...(partStyle ? {styleId: partStyle} : {})};
  const visibleParts = PARTS.filter(p => (category === 'All' || p.category === category) && `${p.name} ${p.description}`.toLowerCase().includes(search.toLowerCase()) && (filter === 'all' || (filter === 'owned' ? owned.includes(p.id) : filter === 'favorites' ? favorites.includes(p.id) : recent.includes(p.id))));

  function setDocument(next: History) {historyRef.current = next; setHistory(next);}
  function changeHistory(direction: 'undo' | 'redo') {
    if (controlsDisabled) return;
    const previous = historyRef.current, next = direction === 'undo' ? undoHistory(previous) : redoHistory(previous);
    if (next === previous) return;
    finishTool(); setDocument(next); setBoardSize({width: next.present.width, height: next.present.height});
    if (!conflictRef.current) setError('');
    setMessage(direction === 'undo' ? 'Undid the last edit. Choose a part or drag one on the green.' : 'Redid the last edit. Choose a part or drag one on the green.');
  }
  function edit(next: HoleSnapshot | ((h: HoleSnapshot) => HoleSnapshot)) {
    if (controlsDisabled) return;
    const previous = historyRef.current;
    const value = typeof next === 'function' ? next(previous.present) : next;
    setDocument(pushHistory(previous, contentKey(value) === contentKey(previous.present) ? value : upgradeForEditing(value))); setPlacementHint(undefined); setError(''); setPublished(undefined);
  }
  function recoverValue(): EditorRecovery {return {hole: historyRef.current.present, draft: draftRef.current, savedKey: savedKeyRef.current, ...recoverySelection(selectionRef.current,historyRef.current.present), topDown, recent, favorites, at: new Date().toISOString()};}
  function restoreSelection(local: EditorRecovery, restored: HoleSnapshot) {
    const selection=recoverySelection(local,restored);
    setSelectedId(selection.selectedId);setSelectedSceneryId(selection.selectedSceneryId);
    if(selection.selectedSceneryId){setTool('select');setTray('scenery');}
  }
  function rememberDraft(value: Draft) {draftRef.current = value; setDraft(value); savedKeyRef.current = contentKey(value.hole); setSavedKey(savedKeyRef.current);}
  async function saveLatest(): Promise<Draft> {
    if (conflictRef.current) throw Error('A newer version was saved elsewhere. Save your recovery copy to continue.');
    if (saveFlight.current) {await saveFlight.current; return saveLatest();}
    if (draftRef.current && savedKeyRef.current === contentKey(historyRef.current.present)) return draftRef.current;
    const snapshot = historyRef.current.present, submittedKey = contentKey(snapshot), oldDraft = draftRef.current;
    if (!validateHole(snapshot).hole) throw Error('Check the highlighted course settings before saving.');
    setSaveState('saving');
    const flight = (async () => {try {
      const result = await api<Draft>('/drafts', {method: 'POST', body: JSON.stringify({id: oldDraft?.id, revision: oldDraft?.revision, hole: snapshot})});
      if (!mounted.current) {
        const latest = recoverValue();
        await writeRecovery(profile.id, {...latest, hole: contentKey(latest.hole) === submittedKey ? result.hole : latest.hole, draft: result, savedKey: contentKey(result.hole)}).catch(() => {});
        return result;
      }
      if (contentKey(historyRef.current.present) === submittedKey) setDocument({...historyRef.current, present: result.hole});
      rememberDraft(result); setSaveState('saved');
      try {await writeRecovery(profile.id, {...recoverValue(), draft: result, savedKey: contentKey(result.hole)});} catch {setStorageWarning('Browser recovery is unavailable. Export a copy before leaving.');}
      return result;
    } catch (e) {
      if (mounted.current) {
        const text = cleanError(e), status = (e as {status?: number})?.status;
        if (status === 409 || /conflict|revision|newer version/i.test(text)) {
          conflictRef.current = true; setConflict(true); setError('This draft changed in another tab. Your edits are kept here. Save a recovery copy to keep both versions.');
          try {await writeConflict(profile.id, recoverValue());} catch {setStorageWarning('Export your draft now to keep a recovery file.');}
        } else setError(navigator.onLine ? text : 'You are offline. Keep this tab open or export a copy. Reconnect to test or publish.');
        setSaveState(navigator.onLine ? 'error' : 'local');
      }
      throw e;
    } finally {saveFlight.current = null;}})();
    saveFlight.current = flight;
    return flight;
  }

  useEffect(() => {
    mounted.current = true;
    if (initialDraft) {
      readRecovery(profile.id).then(local => {
        if (!mounted.current || !local) return;
        setRecent(local.recent || []); setFavorites(local.favorites || []);
        if (local.draft?.id === initialDraft.id) {restoreSelection(local,initialDraft.hole); setTopDown(local.topDown);}
      }).catch(() => {}).finally(() => {if (mounted.current) setReady(true);});
      return () => {mounted.current = false;};
    }
    readRecovery(profile.id).then(async local => {
      if (!mounted.current || !local) return;
      const recovered = validateHole({...local.hole, title: local.hole.title.trim() || 'Untitled hole'}).hole;
      if (!recovered) {setStorageWarning('The saved browser copy could not be read. Open your server draft from Details.'); return;}
      setDocument({past: [], present: recovered, future: []});
      draftRef.current = local.draft; setDraft(local.draft); savedKeyRef.current = local.savedKey; setSavedKey(local.savedKey);
      restoreSelection(local,recovered); setTopDown(local.topDown); setRecent(local.recent || []); setFavorites(local.favorites || []);
      setBoardSize({width: local.hole.width, height: local.hole.height});
      setMessage('Your last draft is back. Carry on where you left off.');
      if (local.draft) {
        try {
          const server = await api<Draft>(`/drafts/${local.draft.id}`);
          if (!mounted.current) return;
          if (server.revision !== local.draft.revision) {
            if (contentKey(local.hole) === local.savedKey) {setDocument({past: [], present: server.hole, future: []}); rememberDraft(server);restoreSelection(local,server.hole);}
            else {conflictRef.current = true; setConflict(true); setError('There is a newer saved version. Save a recovery copy to preserve your local edits.');}
          } else rememberDraft({...server, hole: server.hole});
        } catch {setMessage('Recovered on this device. Reconnect to sync your draft.');}
      }
    }).catch(() => setStorageWarning('Browser recovery is unavailable. Export a copy before leaving.')).finally(() => {if (mounted.current) setReady(true);});
    return () => {mounted.current = false;};
  }, [profile.id]);

  useEffect(() => {
    if (!initialDraft) return;
    if (initialDraft.id === draftRef.current?.id && contentKey(initialDraft.hole) === contentKey(historyRef.current.present)) {rememberDraft(initialDraft); setSaveState('saved');}
  }, [initialDraft]);
  useEffect(() => {
    let cancelled = false;
    api<{styles: BuildStyle[]; ownedIds: string[]}>('/styles').then(value => {if (!cancelled) {setStyles(value.styles); setOwnedStyles(value.ownedIds); setStyleLoaded(true);}}).catch(() => {if (!cancelled) setStyleLoaded(false);});
    return () => {cancelled = true;};
  }, [profile.id, profile.editions.length]);
  useEffect(() => {
    if (!ready) return;
    const localTimer = window.setTimeout(() => {writeRecovery(profile.id, recoverValue()).catch(() => setStorageWarning('Browser recovery is unavailable. Export a copy before leaving.'));}, 180);
    const serverTimer = window.setTimeout(() => {if (!conflictRef.current && contentKey(historyRef.current.present) !== savedKeyRef.current) void saveLatest().catch(() => {});}, 1100);
    return () => {window.clearTimeout(localTimer); window.clearTimeout(serverTimer);};
  }, [currentKey, ready, selectedId, selectedSceneryId, topDown, recent, favorites, savedKey]);
  useEffect(() => {
    const reconnect = () => {if (ready && !conflictRef.current) void saveLatest().catch(() => {});};
    window.addEventListener('online', reconnect); return () => window.removeEventListener('online', reconnect);
  }, [ready]);
  useEffect(() => {
    const exit = (e: BeforeUnloadEvent) => {if (contentKey(historyRef.current.present) !== savedKeyRef.current) {e.preventDefault(); e.returnValue = '';}};
    window.addEventListener('beforeunload', exit); return () => window.removeEventListener('beforeunload', exit);
  }, []);
  useEffect(() => {
    if (!published || shareTarget) return;
    const previous = document.activeElement as HTMLElement | null;
    const panel = publishedDialog.current;
    const focusable = () => [...(panel?.querySelectorAll<HTMLElement>('button, input, a[href]') || [])];
    focusable()[0]?.focus();
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {e.preventDefault(); setPublished(undefined);}
      if (e.key === 'Tab') {
        const items = focusable(), first = items[0], last = items[items.length-1];
        if (e.shiftKey && document.activeElement === first) {e.preventDefault(); last?.focus();}
        else if (!e.shiftKey && document.activeElement === last) {e.preventDefault(); first?.focus();}
      }
    };
    document.addEventListener('keydown', keys);
    return () => {document.removeEventListener('keydown', keys); previous?.focus();};
  }, [published,shareTarget]);
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select, [contenteditable="true"]') || controlsDisabled) return;
      if ((e.target as HTMLElement)?.closest('.editor-scenery-grid') && ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {e.preventDefault(); changeHistory(e.shiftKey ? 'redo' : 'undo');}
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {e.preventDefault(); changeHistory('redo');}
      else if (e.key === 'Escape') finishTool();
      else if ((selectedId||selectedSceneryId) && (e.key === 'Delete' || e.key === 'Backspace')) {e.preventDefault(); deleteSelected();}
      else if (e.key.toLowerCase() === 'r' && canRotatePart) {e.preventDefault(); rotateActivePart();}
      else if ((selectedId||selectedSceneryId) && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {e.preventDefault(); duplicateSelected();}
      else if ((selectedId||selectedSceneryId) && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {e.preventDefault(); nudge(e.key === 'ArrowLeft' ? -.25 : e.key === 'ArrowRight' ? .25 : 0, e.key === 'ArrowUp' ? -.25 : e.key === 'ArrowDown' ? .25 : 0);}
    };
    window.addEventListener('keydown', keys); return () => window.removeEventListener('keydown', keys);
  }, [selected, selectedScenery, sceneryPlacement, controlsDisabled, tool, placementRotation, copyPart, canRotatePart]);

  function returnToCourse() {
    boardElement.current?.scrollIntoView({behavior:'instant',block:'start'});
    boardElement.current?.querySelector<HTMLCanvasElement>('canvas')?.focus({preventScroll:true});
  }
  function chooseScenery(assetId:SceneryAssetId,scale=1,rotation=0){
    const placement=suggestScenery(historyRef.current.present,assetId,'scenery-preview',scale,rotation);
    setSceneryPreview(placement);setSelectedSceneryId(undefined);setSelectedId(undefined);setCopyPart(undefined);setPartStyle(undefined);setPreview(undefined);setTool('place');setTray('scenery');setPlacementHint(undefined);setError('');
    setMessage(`Choose a garden spot for ${sceneryName(assetId)}. Keep it clear of the playing floor.`);
    returnToCourse();
  }
  function changeSceneryPreview(changes:Partial<SceneryPlacement>){setSceneryPreview(current=>current?{...current,...changes}:current);setPlacementHint(undefined);setError('');}
  function placeScenery(x:number,y:number){
    if(controlsDisabled||!sceneryPlacement)return;
    try{const id=uuid();edit(h=>putScenery(h,{...sceneryPlacement,id,x,y}));setSelectedSceneryId(id);setSelectedId(undefined);setSceneryPreview(undefined);setTool('select');setMessage('Decoration placed. Drag it to move, or use Rotate and Duplicate.');}catch(e){setError(cleanError(e));}
  }
  function selectScenery(id:string){
    setSelectedId(undefined);setSceneryPreview(undefined);setCopyPart(undefined);setPreview(undefined);setPlacementHint(undefined);
    if(tool==='erase'){edit(h=>removeScenery(h,id));setSelectedSceneryId(undefined);setMessage('Decoration removed. Undo brings it back.');return;}
    setSelectedSceneryId(id);setTool('select');setMessage('Drag this decoration beside the green. R rotates; arrow keys nudge.');
  }
  function moveScenery(id:string,x:number,y:number){
    const current=historyRef.current.present.scenery?.find(item=>item.id===id);if(!current||controlsDisabled)return;
    try{edit(h=>putScenery(h,{...current,x,y},id));setSelectedSceneryId(id);setSelectedId(undefined);setTool('select');setMessage('Decoration moved. Undo restores its previous position.');}catch(e){setError(cleanError(e));}
  }
  function updateScenery(changes:Partial<SceneryPlacement>){
    if(!selectedScenery)return;
    try{edit(h=>putScenery(h,{...selectedScenery,...changes},selectedScenery.id));setMessage('Decoration updated. Undo is always here.');}catch(e){setError(cleanError(e));}
  }
  function choosePart(p: PartDefinition) {
    setSelectedSceneryId(undefined);setSceneryPreview(undefined);
    setPreview(p); setSelectedId(undefined); setPartStyle(undefined); setCopyPart(undefined); setPlacementRotation(0); setPlacementHint(undefined); setFineTune(false);
    if (!owned.includes(p.id)) {setTool('select'); return;}
    setPart(p.id); setTool('place'); setRecent(prev => [p.id, ...prev.filter(id => id !== p.id)].slice(0, 8));
    setMessage(GROUND.has(p.id) ? `Drag across the green to paint ${p.name.toLowerCase()}. One Undo removes the whole stroke.` : `Position the ${p.name.toLowerCase()}, then release to place. R rotates the preview.`);
    boardElement.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
  }
  function finishTool() {setTool('select'); setSelectedId(undefined); setSelectedSceneryId(undefined);setSceneryPreview(undefined);setCopyPart(undefined); setPlacementHint(undefined); setPreview(undefined); setFineTune(false); setMessage('Choose a part or decoration, or drag something already on the course.');}
  function rotateActivePart() {if (controlsDisabled || !canRotatePart) return; if (tool === 'place') rotatePlacement(); else rotateSelected();}
  function rotatePlacement() {if(sceneryPlacement){changeSceneryPreview({rotation:(sceneryPlacement.rotation+45)%360});return;}if(copyPart)setCopyPart(p => p ? {...p, rotation:(p.rotation+45)%360, config:{...p.config,...(['boost','fan','conveyor'].includes(p.partId)?{direction:((p.config.direction??p.rotation)+45)%360}:{})}} : p);else setPlacementRotation(v => (v+45)%360);}
  function paint(cells: {x:number;y:number}[], erase: boolean) {
    if(busy || !erase && !owned.includes(part)) return;
    try {edit(h => requireSceneryClear(paintStroke(h,cells,GROUND.has(part) ? part as 'fairway'|'sand'|'rough'|'water'|'ice' : 'fairway',buildElevation,erase)));setMessage(`${erase ? 'Erased' : 'Painted'} ${new Set(cells.map(c=>c.x+','+c.y)).size} squares. One Undo restores this stroke.`);} catch(e) {setError(cleanError(e));}
  }
  function moveObject(id: string, x: number, y: number) {
    const current=historyRef.current.present,p=current.objects.find(p=>p.id===id);if(!p)return;
    const feedback=placementFeedback(current,{...p,x,y},id);setPlacementHint(feedback);
    if(!feedback.valid){setError(feedback.reason);return;}
    edit(h=>({...h,objects:h.objects.map(p=>p.id===id?{...p,x:feedback.x,y:feedback.y}:p)}));setSelectedId(id);setTool('select');setMessage('Part moved. Drag it again, rotate it, or choose Done.');
  }
  function place(x: number, y: number) {
    if (busy) return;
    if(sceneryPlacement){placeScenery(x,y);return;}
    setPosition({x,y});
    if(tool==='erase'){paint([{x:Math.floor(x),y:Math.floor(y)}],true);return;}
    if(tool!=='place')return;
    if(!owned.includes(part)){setError('Play the source hole to unlock this part first.');return;}
    const feedback=placementFeedback(historyRef.current.present,{...placement,x,y});setPlacementHint(feedback);
    if(!feedback.valid){setError(feedback.reason);return;}
    if(GROUND.has(part)){paint([{x:feedback.x,y:feedback.y}],false);return;}
    if(partStyle&&!ownedStyles.includes(partStyle)){setError('Complete the source campaign to earn this style before placing it.');return;}
    const nextId=uuid();let next=stamp(historyRef.current.present,part,feedback.x,feedback.y,nextId,placement.elevation);
    const id=['tee','cup'].includes(part)?next.objects.find(p=>p.partId===part)!.id:nextId;
    next={...next,objects:next.objects.map(p=>p.id===id?{...p,...placement,id,x:feedback.x,y:feedback.y,config:{...placement.config,...(p.config.linkId?{linkId:p.config.linkId}:{})}}:p)};
    edit(next);setSelectedId(id);setTool('select');setCopyPart(undefined);setPlacementHint(undefined);setMessage('Placed. Drag the part to move it, or use Rotate, Duplicate and Delete.');
  }
  function selectObject(id: string) {
    setSelectedSceneryId(undefined);setSceneryPreview(undefined);
    if (tool === 'erase') {edit(h => removeObject(h, id)); setMessage('Rail gap or obstacle removed. Undo brings it back.'); return;}
    setSelectedId(id); setTool('select'); setCopyPart(undefined); setPreview(undefined); setPlacementHint(undefined); setMessage('Drag this part to move it. R rotates; arrow keys nudge by ¼ tile.');
  }
  function updateSelected(changes: Partial<PlacedPart>) {edit(h => ({...h, objects: h.objects.map(p => p.id === selectedId ? {...p, ...changes} : p)}));}
  function rotateSelected() {if(selectedScenery){updateScenery({rotation:(selectedScenery.rotation+45)%360});return;}edit(h => ({...h, objects: h.objects.map(p => p.id === selectedId ? {...p, rotation: (p.rotation + 45) % 360, config: {...p.config,...(['boost','fan','conveyor'].includes(p.partId)?{direction:((p.config.direction??p.rotation)+45)%360}:{})}} : p)}));}
  function nudge(x: number, y: number) {if(selectedScenery){moveScenery(selectedScenery.id,selectedScenery.x+x,selectedScenery.y+y);return;}edit(h => ({...h, objects: h.objects.map(p => p.id === selectedId ? {...p, x: Math.max(.25, Math.min(h.width-.25, snap(p.x+x))), y: Math.max(.25, Math.min(h.height-.25, snap(p.y+y)))} : p)}));}
  function deleteSelected() {if(selectedScenery){edit(h=>removeScenery(h,selectedScenery.id));setSelectedSceneryId(undefined);setPlacementHint(undefined);setMessage('Decoration removed. Undo brings it back.');return;}edit(h => removeObject(h, selectedId || '')); setSelectedId(undefined);}
  function duplicateSelected() {
    if(selectedScenery){if((hole.scenery?.length||0)>=48){setError('The garden has 48 decorations. Remove one before duplicating.');return;}chooseScenery(selectedScenery.assetId,selectedScenery.scale,selectedScenery.rotation);setMessage('Choose a new garden spot for the copy. The original stays in place.');return;}
    if (!selected || ['tee', 'cup'].includes(selected.partId)) return;
    if (hole.objects.length >= 400) {setError('This hole has 400 objects. Remove one before duplicating.'); return;}
    if (['spinner', 'swing'].includes(selected.partId) && hole.objects.filter(p => ['spinner','swing'].includes(p.partId)).length >= 12) {setError('Use at most 12 moving obstacles.'); return;}
    if (['windmill','waterfall','loop','cat'].includes(selected.partId) && hole.objects.filter(p => ['windmill','waterfall','loop','cat'].includes(p.partId)).length >= 12) {setError('Use at most 12 cats, loops, windmills or waterfalls.'); return;}
    setPart(selected.partId);setCopyPart({...selected,id:'placement-preview',config:{...selected.config,...(selected.partId==='portal'?{linkId:undefined}:{})}});setPartStyle(selected.styleId);setSelectedId(undefined);setTool('place');setPlacementHint(undefined);setMessage('Choose where to put the copy. The original stays in place.');
    boardElement.current?.scrollIntoView({behavior:'smooth',block:'center'});
  }
  async function test() {
    setError(''); if (errors.length) {setError(errors[0]); return;}
    setBusy(true);
    try {const saved = await saveLatest(); if (contentKey(saved.hole) !== contentKey(historyRef.current.present)) {setError('Your last edit is still saving. Try Test again.'); return;} onTest(saved);} catch (e) {setError(cleanError(e));} finally {setBusy(false);}
  }
  async function publish() {
    setBusy(true); setError('');
    try {
      const saved = await saveLatest();
      if (!saved.proofHash) throw Error('Test from the tee and finish this exact version before publishing.');
      const result = await api<{hole: HoleSnapshot; url: string}>(`/drafts/${saved.id}/publish`, {method: 'POST', body: JSON.stringify({revision: saved.revision})});
      setPublished(result); setMessage('Your hole is published. Send it to someone and let the putting begin.');
      void api<Profile>('/collection').then(onProfile).catch(() => {});
    } catch (e) {setError(cleanError(e));} finally {setBusy(false);}
  }
  async function saveCopy() {
    setBusy(true);
    try {
      const value = {...historyRef.current.present, id: `local-${uuid()}`, title: `${hole.title.slice(0, 44)} (recovery copy)`, version: 1};
      const result = await api<Draft>('/drafts', {method: 'POST', body: JSON.stringify({hole: value})});
      conflictRef.current = false; setConflict(false); setDocument({past: [], present: result.hole, future: []}); rememberDraft(result); setError(''); setSaveState('saved'); setMessage('Recovery copy saved. Both versions are safe.');
    } catch (e) {setError(cleanError(e));} finally {setBusy(false);}
  }
  function exportHole() {
    const blob = new Blob([JSON.stringify(historyRef.current.present, null, 2)], {type: 'application/json'}), url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = `${hole.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50) || 'my-hole'}.infini-golf.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); setMessage('Course file exported. Importing it never grants parts or editions.');
  }
  async function importHole(e: ChangeEvent<HTMLInputElement>) {
    if (controlsDisabled) return;
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    setBusy(true);
    try {
      if (file.size > 512000) throw Error('Choose a course file smaller than 512 KB.');
      const imported = readImport(await file.text(), profile, `local-${uuid()}`);
      await saveLatest();
      draftRef.current = undefined; setDraft(undefined); savedKeyRef.current = ''; setSavedKey('');
      sceneIdentity.current=imported.id;setDocument({past: [], present: imported, future: []}); finishTool(); setBoardSize({width: imported.width, height: imported.height}); setError('');
      setMessage('Course imported with creator credit. Replace any locked parts or editions before testing.');
    } catch (e) {setError(cleanError(e));} finally {setBusy(false);}
  }
  async function openDraft(value: Draft) {
    if (controlsDisabled) return;
    setBusy(true);
    try {
      if (dirty) await saveLatest();
      const fresh = await api<Draft>(`/drafts/${value.id}`);sceneIdentity.current=fresh.id; setDocument({past: [], present: fresh.hole, future: []}); rememberDraft(fresh); setSavedDrafts(null); finishTool(); setBoardSize({width: fresh.hole.width, height: fresh.hole.height}); setError(''); setMessage('Draft opened.');
    } catch (e) {setError(cleanError(e));} finally {setBusy(false);}
  }
  async function close() {
    if (controlsDisabled) return;
    setBusy(true);
    try {await writeRecovery(profile.id, recoverValue()); onClose();}
    catch {try {await saveLatest(); onClose();} catch {setError('Browser recovery and online saving are unavailable. Keep this tab open or export a copy before reloading.');}}
    finally {if (mounted.current) setBusy(false);}
  }
  async function openCourses() {
    setCoursePanel(true); setCourseBusy(true); setCourseError('');
    try {
      const [allHoles, mine] = await Promise.all([api<HoleSnapshot[]>('/discover'), api<Course[]>('/courses?mine=true')]);
      const own = allHoles.filter(h => h.creatorId === profile.id); setOwnHoles(own); setCourses(mine);
      if (!courseParts.length && !courseEdit && own.length) setCourseParts([{holeId: own[0].id, version: own[0].version, title: own[0].title, par: own[0].par}]);
    } catch (e) {setCourseError(cleanError(e));} finally {setCourseBusy(false);}
  }
  function courseMove(index: number, delta: number) {const next = index + delta; if (next < 0 || next >= courseParts.length) return; setCourseParts(v => {const copy = [...v]; [copy[index],copy[next]] = [copy[next],copy[index]]; return copy;}); setCourseResult(undefined);}
  async function publishCourse() {
    setCourseBusy(true); setCourseError('');
    try {
      const value = await api<Course>('/courses', {method:'POST',body:JSON.stringify({id:courseEdit?.id,revision:courseEdit?.version,title:courseTitle,description:courseDescription,holes:courseParts.map(p => ({holeId:p.holeId,version:p.version}))})});
      setCourseResult(value); setCourseEdit(value); setCourses(v => [value,...v.filter(c => c.id !== value.id)]);
    } catch (e) {setCourseError(cleanError(e));} finally {setCourseBusy(false);}
  }
  const progress = cleared ? 'Ready to share' : 'Finish a test to publish';
  const saveLabel = conflict ? 'Version conflict' : saveState === 'saving' ? 'Saving…' : dirty ? navigator.onLine ? saveState === 'error' ? 'Save failed · retry' : 'Unsaved edits' : 'Offline · unsaved' : draft ? 'Saved' : 'On this device';

  return <section className="editor" aria-label="Course builder" aria-busy={busy || !ready}>
    <fieldset className="editor-controls" disabled={controlsDisabled} aria-label="Editor controls">
    <header className="editor-header">
      <button className="editor-back editor-icon" onClick={() => void close()} aria-label="Back to game"><ArrowLeft size={21}/></button>
      <div className="editor-heading"><span className="editor-eyebrow">THE LITTLE COURSE BUILDER</span><input aria-label="Hole title" maxLength={60} value={hole.title} onChange={e => edit(h => ({...h, title: e.target.value}))}/></div>
      <button className="editor-save-status" onClick={() => void saveLatest().catch(() => {})} disabled={busy || saveState === 'saving'} title="Save draft now">{saveState === 'saving' ? <LoaderCircle size={15} className="editor-spin"/> : !dirty && draft ? <CheckCircle2 size={15}/> : <Save size={15}/>}<span>{saveLabel}</span></button>
      <button className="editor-icon" onClick={() => {setTray('settings');}} aria-label="Course settings"><Settings2 size={21}/></button>
    </header>

    <div className="editor-toolbar" role="toolbar" aria-label="Building tools">
      <div className="editor-tool-group"><button aria-pressed={tool === 'select'} onClick={finishTool}><MousePointer2 size={18}/><span>Select</span></button><button aria-pressed={tool === 'place'} onClick={() => {setTool('place');setSelectedId(undefined);setSelectedSceneryId(undefined);setCopyPart(undefined);setPlacementHint(undefined);if (!owned.includes(part)) setPart('fairway');}}><Paintbrush size={18}/><span>Place</span></button><button aria-pressed={tool === 'erase'} onClick={() => {setTool('erase');setSelectedId(undefined);setSelectedSceneryId(undefined);setSceneryPreview(undefined);setPlacementHint(undefined);setMessage('Drag to erase floor. Tap an obstacle or decoration to remove it. Undo restores a whole stroke.');}}><Eraser size={18}/><span>Erase</span></button></div>
      <button className="editor-rotate" aria-label={sceneryPlacement||selectedScenery?'Rotate scenery':'Rotate part'} title={rotateHint} disabled={!canRotatePart || controlsDisabled} onClick={rotateActivePart}><RotateCw size={18}/><span>Rotate</span><kbd aria-hidden="true">R</kbd></button>
      <div className="editor-tool-group"><button className="editor-icon" aria-label="Undo" title="Undo · Ctrl Z" disabled={!history.past.length || busy} onClick={() => changeHistory('undo')}><Undo2 size={19}/></button><button className="editor-icon" aria-label="Redo" title="Redo · Ctrl Shift Z" disabled={!history.future.length || busy} onClick={() => changeHistory('redo')}><Redo2 size={19}/></button></div>
      <span className="editor-grid-info"><Grid3X3 size={14}/> ¼ tile snap</span>
      <div className="editor-camera-tools" role="group" aria-label="Camera view"><button onClick={() => setViewRotation(v => (v + 315) % 360)} aria-label="Rotate view left" title="Turn the camera left 45°. Course parts stay in place."><RotateCcw size={17}/><span>Rotate view left</span></button><button onClick={() => setViewRotation(v => (v + 45) % 360)} aria-label="Rotate view right" title="Turn the camera right 45°. Course parts stay in place."><RotateCw size={17}/><span>Rotate view right</span></button><button aria-label={topDown ? "Angled view" : "Top view"} className="editor-view" onClick={() => setTopDown(!topDown)} aria-pressed={topDown}><Maximize2 size={16}/><span>{topDown ? 'Angled view' : 'Top view'}</span></button></div>
    </div>

    <div className="editor-active-tool" aria-label="Current building tool"><div><span className="editor-active-icon">{sceneryPlacement||selectedScenery?<Sparkles size={21}/>:<PartIcon id={tool==='place'?part:selected?.partId||'tee'} size={21}/>}</span><div><strong>{sceneryPlacement?`Placing ${sceneryName(sceneryPlacement.assetId)}`:selectedScenery?`Moving ${sceneryName(selectedScenery.assetId)}`:tool==='place'?`${GROUND.has(part)?'Painting':'Placing'} ${partName(part)}`:tool==='erase'?'Erase floor, parts or scenery':selected?`Moving ${partName(selected.partId)}`:'Choose a part. Make it yours.'}</strong><p role="status" className={activePlacementHint&&!activePlacementHint.valid?'is-invalid':''}>{activePlacementHint?.reason || (selectedScenery?'Keep clear of the playing floor · R rotates · Undo is always here.':selected?'Drag to move · R to rotate · Undo is always here.':tool==='select'?'Pick a part or scenery below, then position it on the course.':'Position on the green. Escape or Done finishes this tool.')}</p></div></div><div className="editor-active-actions">{tool==='place'&&(sceneryPlacement||!GROUND.has(part))&&<button onClick={rotatePlacement} aria-label="Rotate placement preview"><RotateCw size={16}/><span>Rotate · {sceneryPlacement?.rotation??copyPart?.rotation??placementRotation}°</span></button>}{(tool!=='select'||selected||selectedScenery)&&<button className="editor-done" onClick={finishTool}><Check size={16}/>Done</button>}</div></div>

    <div className="editor-build-height"><label><Layers size={17}/> Build height <input aria-label="Build height" type="number" min="0" max="8" step=".25" disabled={!!sceneryPlacement||!!selectedScenery} value={buildElevation} onChange={e => setBuildElevation(clampElevation(Number(e.target.value)))}/><span>tiles</span></label><p>{sceneryPlacement||selectedScenery?'Scenery rests in the garden beside your course.':'Paint floor or place parts at this height. Ramps connect levels.'}</p><button onClick={() => {setPart('fairway'); setTool('place'); setSelectedId(undefined);setSelectedSceneryId(undefined);setSceneryPreview(undefined); setPartStyle(undefined);setCopyPart(undefined);setPlacementHint(undefined); setMessage(`Paint fairway at height ${buildElevation}. Each square has one floor level.`);}}><Paintbrush size={14}/>Paint terrain</button></div>

    <main className="editor-workspace">
      <div className="editor-board-column">
        <div ref={boardElement} className="editor-board" aria-label="Interactive course canvas">
          <div className="editor-board-badge"><span className="editor-dot"/> {hole.width} × {hole.height} <span>·</span> PAR {hole.par}</div>
          <CourseScene hole={sceneHole} mode="edit" onSelect={id=>{setFineTune(false);selectObject(id);}} onPlace={place} selectedId={selectedId} selectedSceneryId={selectedSceneryId} selectedPart={tool === 'place'&&!sceneryPlacement ? part : undefined} buildElevation={sceneryPlacement||selectedScenery?0:tool === 'select' && selected ? partElevation(hole, selected) : buildElevation} topDown={topDown} cameraRotation={viewRotation} onCameraRotation={setViewRotation} centerToken={centerToken} profile={profile} editor={{tool, placement:tool==='place'&&!sceneryPlacement?placement:undefined, sceneryPlacement, disabled:controlsDisabled, onMove:moveObject, onPaint:paint, onPreview:setPlacementHint, onCancel:finishTool, onPlaceScenery:placeScenery, onMoveScenery:moveScenery, onSelectScenery:selectScenery}}/>
          <div className="editor-board-tip"><Info size={15}/><span>{sceneryPlacement?'Place beside the playing floor · R rotates':selectedScenery?'Drag this decoration to move · R rotates':tool === 'select' ? selected ? 'Drag this part to move · R rotates' : 'Drag a part or decoration to move it' : tool === 'erase' ? 'Drag to erase floor · tap a part or decoration to remove it' : GROUND.has(part) ? 'Drag to paint · one Undo per stroke' : 'Position the preview · release to place'}</span></div>
        </div>
        <div className="editor-camera-help"><span>Shift-drag or WASD to pan · scroll or pinch to zoom · Home finds the tee</span><button onClick={() => setCenterToken(v => v + 1)}><Target size={15}/>Find tee</button></div>
        {sceneryPlacement&&<SceneryPlacementControls placement={sceneryPlacement} count={hole.scenery?.length||0} onChange={changeSceneryPreview} onPlace={()=>placeScenery(sceneryPlacement.x,sceneryPlacement.y)} onReturnToCourse={returnToCourse} issue={sceneryIssue&&!sceneryIssue.valid?sceneryIssue.reason:undefined} disabled={controlsDisabled}/>}
        {selectedScenery&&<SceneryControls placement={selectedScenery} onMove={(x,y)=>moveScenery(selectedScenery.id,x,y)} onScale={scale=>updateScenery({scale})} onRotate={rotateSelected} onDuplicate={duplicateSelected} onDelete={deleteSelected} onDone={finishTool} disabled={controlsDisabled}/>}
        {selected && <section className="editor-selection" aria-label="Selected object controls">
          <div className="editor-selected-name"><PartIcon id={selected.partId} size={21}/><div><strong>{partName(selected.partId)}</strong><small>{selected.x.toFixed(2)}, {selected.y.toFixed(2)} · {selected.rotation}° <span className="editor-height-badge">Height {partElevation(hole, selected)}</span></small></div></div>
          <div className="editor-selection-actions"><button onClick={rotateSelected} aria-label="Rotate selected part"><RotateCw size={18}/><span>Rotate</span></button><button onClick={duplicateSelected} disabled={['tee','cup'].includes(selected.partId)} title={['tee','cup'].includes(selected.partId) ? 'Every hole has one tee and one cup.' : 'Duplicate part'} aria-label="Duplicate selected part"><Copy size={18}/></button><button onClick={deleteSelected} disabled={['tee','cup'].includes(selected.partId)} title={['tee','cup'].includes(selected.partId) ? 'Move the tee or cup instead of deleting it.' : 'Delete part'} aria-label="Delete selected part"><Trash2 size={18}/></button><button onClick={() => setSelectedId(undefined)} aria-label="Deselect part"><X size={18}/></button></div>
          <details className="editor-fine-tune" open={fineTune} onToggle={e=>setFineTune(e.currentTarget.open)}><summary><Settings2 size={15}/>Fine tune position & options<ChevronDown size={14}/></summary><div className="editor-fine-fields">
          <div className="editor-selected-fields"><label>X<input aria-label="Selected part X" type="number" min=".25" max={hole.width-.25} step=".25" value={selected.x} onChange={e => updateSelected({x: Math.max(.25, Math.min(hole.width-.25, snap(Number(e.target.value))))})}/></label><label>Y<input aria-label="Selected part Y" type="number" min=".25" max={hole.height-.25} step=".25" value={selected.y} onChange={e => updateSelected({y: Math.max(.25, Math.min(hole.height-.25, snap(Number(e.target.value))))})}/></label>
            <div className="editor-nudges" aria-label="Move in quarter tiles"><button aria-label="Move left" onClick={() => nudge(-.25,0)}><ArrowLeft size={16}/></button><button aria-label="Move up" onClick={() => nudge(0,-.25)}><ArrowUp size={16}/></button><button aria-label="Move down" onClick={() => nudge(0,.25)}><ArrowDown size={16}/></button><button aria-label="Move right" onClick={() => nudge(.25,0)}><ArrowRight size={16}/></button></div>
          </div>
          <div className="editor-elevation-row"><label>Part height<input aria-label="Selected part height" type="number" min="0" max="8" step=".25" value={partElevation(hole, selected)} onChange={e => updateSelected({elevation: clampElevation(Number(e.target.value))})}/></label><button onClick={() => updateSelected({elevation: undefined})} disabled={selected.elevation === undefined}><Layers size={14}/>Follow floor</button><small>{selected.elevation === undefined ? 'Follows the tile underneath.' : 'Fixed height. Use Follow floor to match terrain.'}</small></div>
          {['ramp','loop','windmill','waterfall'].includes(selected.partId) && <div className="editor-feature-controls">
            {['ramp','waterfall'].includes(selected.partId) && <label>{selected.partId === 'waterfall' ? 'Stream length' : 'Ramp length'}<input aria-label={selected.partId === 'waterfall' ? 'Stream length' : 'Ramp length'} type="number" min=".25" max="8" step=".25" value={selected.config.length ?? (selected.partId === 'waterfall' ? 2.5 : 3)} onChange={e => updateSelected({config: {...selected.config, length: Math.max(.25, Math.min(8, snap(Number(e.target.value))))}})}/></label>}
            <label>{selected.partId === 'waterfall' ? 'Stream width' : selected.partId === 'windmill' ? 'Gate width' : 'Track width'}<input aria-label={selected.partId === 'waterfall' ? 'Stream width' : 'Track width'} type="number" min=".5" max="4" step=".1" value={selected.config.width ?? (selected.partId === 'loop' ? 1.2 : 1.8)} onChange={e => updateSelected({config: {...selected.config, width: Math.max(.5, Math.min(4, Number(e.target.value)))}})}/></label>
            {selected.partId !== 'windmill' && <label>{selected.partId === 'waterfall' ? 'Waterfall height' : selected.partId === 'loop' ? 'Loop height' : 'Ramp rise'}<input aria-label={selected.partId === 'waterfall' ? 'Waterfall height' : selected.partId === 'loop' ? 'Loop height' : 'Ramp rise'} type="number" min=".5" max="4" step=".25" value={selected.config.rise ?? (['loop','waterfall'].includes(selected.partId) ? 2 : 1)} onChange={e => updateSelected({config: {...selected.config, rise: Math.max(.5, Math.min(4, snap(Number(e.target.value))))}})}/></label>}
            <label>Direction<select aria-label="Feature direction" value={selected.rotation} onChange={e => updateSelected({rotation: Number(e.target.value)})}>{[0,45,90,135,180,225,270,315].map(n => <option key={n} value={n}>{n}°{n === 0 ? ' · right' : n === 90 ? ' · down' : n === 180 ? ' · left' : n === 270 ? ' · up' : ''}</option>)}</select></label>
            <p>{selected.partId === 'ramp' ? `The arrow climbs from height ${partElevation(hole, selected)} to ${coordinate(partElevation(hole, selected) + (selected.config.rise ?? 1))}. Paint the upper landing at that height.` : selected.partId === 'loop' ? 'Enter along the arrow with enough speed to complete the vertical loop.' : selected.partId === 'waterfall' ? 'Shallow water slows and nudges the ball along the arrow. Rotate to change its flow; height changes the curtain only.' : 'Putt through the arch between the turning blades.'}</p>
          </div>}
          {['rail','diagonal','gate'].includes(selected.partId) && <label className="editor-inline-label">Length<select value={selected.config.length || 1} onChange={e => updateSelected({config: {...selected.config, length: Number(e.target.value)}})}>{[.5,1,1.5,2,3,4,5,6,8].map(n => <option key={n} value={n}>{n} tiles</option>)}</select></label>}
          {['spinner','swing','fan','conveyor','windmill','waterfall','cat'].includes(selected.partId) && <label className="editor-inline-label">{selected.partId === 'waterfall' ? 'Current strength' : 'Motion'}<select value={selected.config.speed || 'medium'} onChange={e => updateSelected({config: {...selected.config, speed: e.target.value as 'slow'|'medium'|'fast'}})}><option>slow</option><option>medium</option><option>fast</option></select></label>}
          {['boost','conveyor','fan'].includes(selected.partId) && <label className="editor-inline-label">Direction<select value={selected.config.direction || 0} onChange={e => updateSelected({config: {...selected.config, direction: Number(e.target.value)}})}>{[0,45,90,135,180,225,270,315].map(n => <option key={n} value={n}>{n}°</option>)}</select></label>}
          {['portal','gate'].includes(selected.partId) && <label className="editor-inline-label">{selected.partId === 'portal' ? 'Linked exit' : 'Pressure switch'}<select value={selected.config.linkId || ''} onChange={e => updateSelected({config: {...selected.config, linkId: e.target.value || undefined}})}><option value="">Choose a target</option>{hole.objects.filter(p => p.id !== selected.id && p.partId === (selected.partId === 'portal' ? 'portal' : 'switch')).map(p => <option key={p.id} value={p.id}>{partName(p.partId)} at {coordinate(p.x)}, {coordinate(p.y)}</option>)}</select></label>}
          <label className="editor-inline-label">Style<select value={selected.styleId || ''} onChange={e => updateSelected({styleId: e.target.value || undefined, editionId: undefined})}><option value="">Standard part</option>{selected.styleId && !ownedStyles.includes(selected.styleId) && <option value={selected.styleId}>Unowned style — replace to publish</option>}{styles.filter(s => s.partId === selected.partId && ownedStyles.includes(s.id)).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="editor-inline-label">Edition<select value={selected.editionId || ''} onChange={e => {const edition = profile.editions.find(v => v.id === e.target.value); updateSelected({editionId: edition?.id, styleId: edition?.styleId});}}><option value="">Standard part</option>{selected.editionId && !profile.editions.some(v => v.id === selected.editionId) && <option value={selected.editionId}>Unowned edition — replace to publish</option>}{profile.editions.filter(e => e.partId === selected.partId).map(e => <option value={e.id} key={e.id}>Shiny #{e.serial} / {e.cap}</option>)}</select></label>
          </div></details>
        </section>}
        <div className={`editor-notice ${error ? 'is-error' : ''}`} role={error ? 'alert' : 'status'}>{error ? <Info size={17}/> : <Sparkles size={17}/>}<span>{error || message}</span>{conflict && <button onClick={() => void saveCopy()} disabled={busy}>Save recovery copy</button>}</div>
        {storageWarning && <p className="editor-storage-warning" role="alert">{storageWarning} <button onClick={exportHole}>Export now</button></p>}
        {errors.length > 0 && <details className="editor-validation" open><summary><Info size={15}/>{errors.length} thing{errors.length === 1 ? '' : 's'} to fix before testing</summary><ul>{errors.map(t => <li key={t}>{t}</li>)}</ul></details>}
        {warnings.length > 0 && <details className="editor-validation"><summary><Info size={15}/>Course design tips · {warnings.length}</summary><ul>{warnings.map(t => <li key={t}>{t}</li>)}</ul><p>These are design hints. Only finishing a verified test proves your hole can be played.</p></details>}
        {hole.source && <p className="editor-credit">Remixed from <a href={`/h/${encodeURIComponent(hole.source.holeId)}?v=${hole.source.version}`}>{sourceCreatorDisplayName(hole.source)}'s original</a> · version {hole.source.version}. Creator credit stays with this course.</p>}
      </div>

      <aside className="editor-panel" aria-label="Builder toolbox">
        <div className="editor-panel-tabs" role="tablist" aria-label="Toolbox sections"><button role="tab" aria-selected={tray === 'parts'} onClick={() => setTray('parts')}><Layers size={16}/>Parts</button><button role="tab" aria-selected={tray === 'scenery'} onClick={() => setTray('scenery')}><Sparkles size={16}/>Scenery</button><button role="tab" aria-selected={tray === 'objects'} onClick={() => setTray('objects')}><List size={16}/>Objects</button><button role="tab" aria-selected={tray === 'settings'} onClick={() => setTray('settings')}><Settings2 size={16}/>Details</button></div>
        {tray==='scenery'&&<SceneryTray placement={sceneryPlacement} count={hole.scenery?.length||0} onChoose={chooseScenery} onReturnToCourse={returnToCourse}/>}
        {tray === 'parts' && <div className="editor-tray">
          <div className="editor-panel-title"><div><h2>A little box of possibility.</h2><p>{owned.length} parts in your collection</p></div><span className="editor-kit-icon"><Layers size={22}/></span></div>
          <label className="editor-search"><Search size={17}/><input type="search" aria-label="Search parts" placeholder="Find a part…" value={search} onChange={e => setSearch(e.target.value)}/></label>
          <div className="editor-categories" aria-label="Part categories">{categories.map(c => <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}</div>
          <div className="editor-part-filter"><label>Show<select aria-label="Filter parts" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}><option value="all">All parts</option><option value="owned">My collection</option><option value="favorites">Favorites</option><option value="recent">Recently used</option></select></label><span>Reusable forever</span></div>
          {category === 'Style' ? <div className="editor-styles"><div className="editor-style-tray"><Sparkles size={27}/><h3>Set the scene.</h3><p>Earn a brand's part by playing its source. Your numbered editions live in a selected part's Edition menu.</p><label>Course world<select value={hole.theme} onChange={e => edit(h => ({...h, theme: e.target.value as HoleSnapshot['theme']}))}>{['garden','boardwalk','clockwork','cloudberry','moss'].map(t => <option key={t}>{t}</option>)}</select></label></div><div className="editor-brand-styles">{styles.filter(s => `${s.name} ${s.attribution}`.toLowerCase().includes(search.toLowerCase()) && (filter !== 'owned' || ownedStyles.includes(s.id))).map(s => <section key={s.id} className={partStyle === s.id ? 'is-active' : ''}><div className="editor-brand-style-icon"><PartIcon id={s.partId} size={26}/>{ownedStyles.includes(s.id) ? <Check size={12}/> : <LockKeyhole size={12}/>}</div><div><strong>{s.name}</strong><small>{s.attribution}</small><span>{partName(s.partId)} · {s.assetUrl ? 'Approved imported geometry' : 'Campaign style'}</span></div>{ownedStyles.includes(s.id) ? <button aria-pressed={partStyle === s.id} onClick={() => {setSelectedSceneryId(undefined);setSceneryPreview(undefined);setPart(s.partId); setPartStyle(s.id);setCopyPart(undefined);setPlacementRotation(0);setPlacementHint(undefined); setTool('place'); setSelectedId(undefined); setPreview(undefined); setMessage(`Tap the course to place ${s.name}. Its origin stays attached.`);}}><Plus size={14}/>Place</button> : <a href={`/h/${encodeURIComponent(s.sourceHoleId)}`}><Play size={13}/>Play to unlock</a>}</section>)}</div>{!styleLoaded && <p className="editor-empty">Brand styles could not load. Reopen the builder when connected.</p>}{styleLoaded && !styles.length && <p className="editor-empty">No approved brand styles are available yet.</p>}</div> : <div className="editor-parts-grid">{visibleParts.map(p => {
            const available = owned.includes(p.id), active = tool === 'place' && !sceneryPlacement && part === p.id;
            return <button className={`editor-part ${!available ? 'is-locked' : ''} ${active ? 'is-active' : ''}`} key={p.id} onClick={() => choosePart(p)} aria-pressed={active} aria-label={`${p.name}${available ? ', owned' : ', locked'}`} style={{'--part-color': p.color} as CSSProperties}><span className="editor-part-art"><PartIcon id={p.id} size={29}/></span><strong>{p.name}</strong><span className="editor-part-meta">{available ? favorites.includes(p.id) ? <><Star size={10}/> Favorite</> : 'Yours to use' : <><LockKeyhole size={10}/> Unlock</>}</span></button>;
          })}</div>}
          {category !== 'Style' && !visibleParts.length && <p className="editor-empty">No parts here yet. Try another filter or play a hole to grow your kit.</p>}
          {preview && <section className={`editor-part-info ${!owned.includes(preview.id) ? 'is-locked' : ''}`} aria-label="Part information"><div><PartIcon id={preview.id}/><strong>{preview.name}</strong><button aria-label={favorites.includes(preview.id) ? 'Remove favorite' : 'Favorite part'} aria-pressed={favorites.includes(preview.id)} onClick={() => setFavorites(v => v.includes(preview.id) ? v.filter(id => id !== preview.id) : [...v, preview.id])}><Star size={17} fill={favorites.includes(preview.id) ? 'currentColor' : 'none'}/></button></div><p>{preview.description}</p>{!owned.includes(preview.id) ? <><p><LockKeyhole size={13}/> {preview.unlock}</p><a className="editor-unlock" href={`/h/${encodeURIComponent(preview.sourceHoleId)}`}><Play size={15}/> Play to unlock<ArrowRight size={15}/></a></> : <span><Check size={13}/> Unlocked · place as many as you like</span>}</section>}
          <details className="editor-coordinate-place"><summary>Place without the canvas<ChevronDown size={14}/></summary><div><label>X<input aria-label="Placement X" type="number" min="0" max={hole.width-.25} step=".25" value={position.x} onChange={e => setPosition(v => ({...v, x: Number(e.target.value)}))}/></label><label>Y<input aria-label="Placement Y" type="number" min="0" max={hole.height-.25} step=".25" value={position.y} onChange={e => setPosition(v => ({...v, y: Number(e.target.value)}))}/></label><button onClick={() => {setFineTune(true);place(position.x, position.y);}} disabled={tool !== 'place'}><Plus size={16}/> Place</button></div><small>Choose a part above, then a board coordinate.</small></details>
        </div>}
        {tray === 'objects' && <div className="editor-object-panel"><h2>Everything on your green.</h2><p>{hole.objects.length} / 400 objects · {hole.surfaces.length} floor squares · {hole.scenery?.length||0} / 48 decorations</p><div className="editor-object-list" role="list" aria-label="Course objects">{hole.objects.map((p, i) => <button role="listitem" key={p.id} aria-pressed={selectedId === p.id} onClick={() => {setFineTune(true);selectObject(p.id);}}><PartIcon id={p.partId} size={20}/><span><strong>{partName(p.partId)} <small>{i + 1}</small></strong><small>{coordinate(p.x)}, {coordinate(p.y)} · {p.rotation}° · Height {partElevation(hole, p)}{p.editionId ? ' · shiny edition' : ''}</small></span>{!owned.includes(p.partId) ? <LockKeyhole size={15}/> : <ArrowRight size={15}/>}</button>)}</div>{!!hole.scenery?.length&&<><h3 className="editor-scenery-list-title">Garden scenery</h3><div className="editor-object-list" aria-label="Placed scenery">{hole.scenery.map((p,i)=><button className="editor-scenery-object" key={p.id} aria-label={`Select ${sceneryName(p.assetId)} ${i+1}`} aria-pressed={selectedSceneryId===p.id} onClick={()=>selectScenery(p.id)}><img src={`/art/scenery/${p.assetId}.png`} alt="" width={36} height={36} loading="lazy"/><span><strong>{sceneryName(p.assetId)} <small>{i+1}</small></strong><small>{coordinate(p.x)}, {coordinate(p.y)} · {p.rotation}° · {Math.round(p.scale*100)}%</small></span><ArrowRight size={15}/></button>)}</div></>}</div>}
        {tray === 'settings' && <div className="editor-settings">
          <h2>Make it yours.</h2><label>Description<textarea maxLength={280} rows={3} placeholder="A little hint or a big challenge?" value={hole.description} onChange={e => edit(h => ({...h, description: e.target.value}))}/></label>
          <div className="editor-setting-row"><label>Par<select value={hole.par} onChange={e => edit(h => ({...h, par: Number(e.target.value)}))}>{Array.from({length: 12}, (_, i) => <option key={i} value={i+1}>{i+1}</option>)}</select></label><label>Challenge<select value={hole.difficulty} onChange={e => edit(h => ({...h, difficulty: e.target.value as HoleSnapshot['difficulty']}))}><option value="gentle">Gentle</option><option value="medium">Medium</option><option value="tricky">Tricky</option></select></label></div>
          <label>World<select value={hole.theme} onChange={e => edit(h => ({...h, theme: e.target.value as HoleSnapshot['theme']}))}>{['garden','boardwalk','clockwork','cloudberry','moss'].map(t => <option key={t}>{t}</option>)}</select></label>
          <section className="editor-board-size"><h3>Room to explore.</h3><p>Up to 64 × 64 tiles. Pan and zoom to build beyond the first green.</p><div className="editor-setting-row"><label>Board width<input aria-label="Board width" type="number" min="6" max="64" value={boardSize.width} onChange={e => setBoardSize(s => ({...s, width: Math.max(6, Math.min(64, Math.round(Number(e.target.value))))}))}/></label><label>Board height<input aria-label="Board height" type="number" min="6" max="64" value={boardSize.height} onChange={e => setBoardSize(s => ({...s, height: Math.max(6, Math.min(64, Math.round(Number(e.target.value))))}))}/></label></div><button onClick={() => {try {const resized = resizeBoard(hole, boardSize.width, boardSize.height); edit(requireSceneryClear(resized)); setMessage('Board resized. Your layout is preserved; paint terrain in the new space.');} catch (e) {setError(cleanError(e));}}}><Maximize2 size={17}/> Resize board</button><small>Floor and parts stay in place. Shrinking is blocked if it would cut anything off.</small></section>
          <details className="editor-preset"><summary>Replace with a template<ChevronDown size={15}/></summary><p>Replaces this layout using the board dimensions above. Undo restores it.</p><label>Shape<select value={preset} onChange={e => setPreset(e.target.value as typeof preset)}><option value="closed">Classic · perimeter rails</option><option value="open">Open green · no rails</option><option value="elbow">Elbow · open edges</option></select></label><button onClick={() => {try{edit(h => requireSceneryClear(makeBoard(h, boardSize.width, boardSize.height, preset))); finishTool(); setBuildElevation(0); setMessage('Fresh board ready. Your previous layout is one Undo away.');}catch(e){setError(cleanError(e));}}}><Grid3X3 size={17}/> Apply board</button></details>
          <div className="editor-file-actions"><button onClick={() => {void api<Draft[]>('/drafts').then(setSavedDrafts).catch(e => setError(cleanError(e)));}}><FolderOpen size={17}/> My drafts</button><button onClick={exportHole}><Download size={17}/> Export JSON</button><button onClick={() => upload.current?.click()}><Upload size={17}/> Import JSON</button><input ref={upload} hidden type="file" accept=".json,application/json" onChange={e => void importHole(e)}/></div>
          {savedDrafts && <div className="editor-drafts"><h3>Saved drafts</h3>{savedDrafts.length ? savedDrafts.map(d => <button key={d.id} onClick={() => void openDraft(d)}><MiniMap hole={d.hole}/><span><strong>{d.hole.title}</strong><small>Revision {d.revision}{d.proofHash ? ' · cleared' : ''}</small></span><ArrowRight size={15}/></button>) : <p>Save your first course to see it here.</p>}</div>}
          <section className="editor-course-builder"><div><Layers size={20}/><h3>Make it a whole course.</h3></div><p>Arrange 1–9 of your verified, published holes into a shareable course.</p><button onClick={() => void openCourses()} disabled={courseBusy}><Plus size={16}/>{courseBusy ? 'Loading…' : 'Arrange a course'}</button>{coursePanel && <div className="editor-course-form">
            {courses.length > 0 && <label>Course<select value={courseEdit?.id || ''} onChange={e => {const c = courses.find(c => c.id === e.target.value); setCourseEdit(c); setCourseTitle(c?.title || 'My little course'); setCourseDescription(c?.description || ''); setCourseParts(c?.holes || []); setCourseResult(undefined); setCourseError('');}}><option value="">New course</option>{courses.map(c => <option value={c.id} key={c.id}>{c.title} · v{c.version}</option>)}</select></label>}
            <label>Course title<input value={courseTitle} maxLength={60} onChange={e => {setCourseTitle(e.target.value);setCourseResult(undefined);}}/></label><label>Course description<textarea rows={2} maxLength={280} value={courseDescription} onChange={e => {setCourseDescription(e.target.value);setCourseResult(undefined);}}/></label>
            <ol className="editor-course-order">{courseParts.map((p,i) => <li key={p.holeId}><span>{i+1}</span><div><strong>{p.title}</strong><small>v{p.version} · Par {p.par}</small></div><button disabled={i === 0} aria-label={`Move course hole ${i+1} up`} onClick={() => courseMove(i,-1)}><ArrowUp size={13}/></button><button disabled={i === courseParts.length-1} aria-label={`Move course hole ${i+1} down`} onClick={() => courseMove(i,1)}><ArrowDown size={13}/></button><button aria-label={`Remove course hole ${i+1}`} onClick={() => {setCourseParts(v => v.filter((_,j) => i !== j));setCourseResult(undefined);}}><X size={13}/></button></li>)}</ol>
            {ownHoles.length > 0 ? <label>Add a published hole<select value="" disabled={courseParts.length >= 9} onChange={e => {const h = ownHoles.find(h => h.id === e.target.value); if (h) setCourseParts(v => [...v,{holeId:h.id,version:h.version,title:h.title,par:h.par}]);setCourseResult(undefined);}}><option value="">Choose from your greens…</option>{ownHoles.filter(h => !courseParts.some(p => p.holeId === h.id)).map(h => <option value={h.id} key={h.id}>{h.title} · v{h.version}</option>)}</select></label> : <p>Publish your first verified hole to add it here.</p>}
            <p>{courseParts.length}/9 holes · Par {courseParts.reduce((n,p) => n+p.par,0)}. Every chosen hole keeps its exact published version.</p><button disabled={courseBusy || !courseParts.length || !courseTitle.trim()} onClick={() => void publishCourse()}><Upload size={16}/>{courseEdit ? `Publish course v${courseEdit.version+1}` : 'Publish course'}</button>
            {courseResult && <div className="editor-course-success" role="status"><CheckCircle2 size={18}/><strong>Course version {courseResult.version} published.</strong><a href={courseResult.url || `/c/${courseResult.id}?v=${courseResult.version}`}>Play & share this course <ArrowRight size={14}/></a><button onClick={() => {const url = new URL(courseResult.url || `/c/${courseResult.id}?v=${courseResult.version}`,location.origin).href; if (navigator.clipboard) void navigator.clipboard.writeText(url).then(() => setCourseError('Course link copied.')).catch(() => setCourseError(`Copy this link: ${url}`)); else setCourseError(`Copy this link: ${url}`);}}><Copy size={14}/>Copy course link</button></div>}
            {courseError && <p className="editor-course-error" role="status">{courseError}</p>}
          </div>}</section>
          <p className="editor-settings-note">Local recovery plus server autosave. Imports keep creator credit and never grant ownership. Any edit needs a new creator clear.</p>
        </div>}
      </aside>
    </main>

    <footer className="editor-footer"><div className="editor-proof"><span className={cleared ? 'is-cleared' : ''}>{cleared ? <Check size={19}/> : <Flag size={19}/>}</span><div><strong>{progress}</strong><small>{cleared ? 'Your exact saved version has a verified clear.' : 'Build it. Beat it. Pass it on.'}</small></div></div><div className="editor-primary-actions"><button className="editor-test" onClick={() => void test()} disabled={busy || !ready || conflict}><Play size={18} fill="currentColor"/><span>{busy ? 'Working…' : 'Test from tee'}</span></button><button className="editor-publish" onClick={() => void publish()} disabled={busy || !cleared || conflict} title={!cleared ? 'Complete a test of this exact draft to publish.' : 'Publish your verified course'}><Upload size={18}/><span>Publish</span></button></div></footer>
    </fieldset>
    {shareTarget&&<ShareDialog target={shareTarget} onClose={()=>setShareTarget(undefined)}/>}
    {published && !shareTarget && <div className="editor-modal-backdrop"><section ref={publishedDialog} className="editor-published" role="dialog" aria-modal="true" aria-labelledby="editor-published-title"><span className="editor-success-icon"><Flag size={30}/></span><p className="editor-eyebrow">A LITTLE COURSE. A NEW CHALLENGE.</p><h2 id="editor-published-title">Your green is live.</h2><MiniMap hole={published.hole}/><h3>{published.hole.title}</h3><p>Version {published.hole.version} is ready to play. Future edits won't change this shared course.</p><label>Share this hole<input readOnly value={new URL(published.url, window.location.origin).href} onFocus={e => e.target.select()}/></label><button className="editor-publish" onClick={() => {
      if (!navigator.clipboard) {setCopyNotice('Select the link above and copy it manually.'); return;}
      void navigator.clipboard.writeText(new URL(published.url, window.location.origin).href).then(() => setCopyNotice('Link copied. Ready to send.')).catch(() => setCopyNotice('Select the link above and copy it manually.'));
    }}><Copy size={18}/> Copy link</button><button onClick={()=>setShareTarget({kind:'hole',id:published.hole.id,version:published.hole.version,title:published.hole.title})}>Share this course</button>{copyNotice && <p role="status">{copyNotice}</p>}<button onClick={() => onPublished(published.hole)}><Play size={17}/> Play published hole</button><button onClick={() => setPublished(undefined)}>Keep building</button></section></div>}
  </section>;
}


