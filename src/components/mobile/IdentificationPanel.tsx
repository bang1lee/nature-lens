'use client';
import {useEffect,useRef,useState} from 'react';
import {LoaderCircle,MoonStar,Sparkles} from 'lucide-react';
import {isLocalApp,localEndpoint,localCapabilitySchema,requestLocalIdentification} from '../../lib/ai/local-client';
import {cloudConfig} from '../../lib/cloud/config';
import {getSupabase} from '../../lib/cloud/client';
import {getOrCreateGuestSession} from '../../lib/cloud/guest-session';
import {checkIdentificationService,type ServiceReadiness} from '../../lib/ai/readiness';
import DecisionResult from './DecisionResult';
import {fromGatewayResult,type IdentificationDecision} from '../../lib/ai/decision';
import {candidateDraft} from '../../lib/ai/apply';
import {identificationEndpoint,requestIdentification} from '../../lib/ai/client';
import type {IdentificationCandidate} from '../../lib/ai/contract';
import type {Observation} from '../../lib/domain';
import {readLibrary,saveObservation} from '../../lib/storage';
import {toggleSavedPrompt} from '../../lib/species-insights';
import DiscoveryPanel from './DiscoveryPanel';
import {preparePhoto} from '../../lib/image';
import ExpertRequest from './ExpertRequest';
import {
  DEFAULT_HARD_TIMEOUT_MS,
  TIMEOUT_GUIDANCE_MESSAGE,
  classifyIdentificationError,
  measureVisiblePaint,
  monotonicNow,
  recordAttemptTelemetry,
  roundDurationMs,
  type AttemptTelemetry,
  type VisiblePaintResult,
} from '../../lib/ai/telemetry';

export type IdentificationIntent={
  consume:()=>boolean;
  cancel:()=>void;
  isPending:()=>boolean;
  startedAt?:number;
  entryPath?:'quick_capture'|'saved_record';
};

type IdentifyTrigger={
  startedAt?:number;
  entryPath?:'quick_capture'|'saved_record';
};

type Props={
  draft?:boolean;
  hideChoice?:boolean;
  hideExpertRequest?:boolean;
  onRetake?:()=>void;
  onBusyChange?:(busy:boolean)=>void;
  record:Observation;
  onApplied:(record:Observation)=>void;
  startIntent?:IdentificationIntent;
  hardTimeoutMs?:number;
};

function ImmediateIdentification({
  record,
  onApplied,
  draft=false,
  onBusyChange,
  onRetake,
  startIntent,
  hideExpertRequest=false,
  hardTimeoutMs=DEFAULT_HARD_TIMEOUT_MS,
}:Props) {
 const [mode,setMode]=useState<'local'|'external'>('external');
 const [localReady,setLocalReady]=useState(false);const [localApp,setLocalApp]=useState(false);
 const [group,setGroup]=useState<'plant'|'insect'>(record.taxonGroup==='insect'?'insect':'plant');
 const [service,setService]=useState<ServiceReadiness>({state:'checking'});
 const [probeAttempt,setProbeAttempt]=useState(0);
 const groups=service.state==='ready'?service.groups:[];const policy=service.state==='ready'?service.policyUrl:'';
 const [consent,setConsent]=useState(Boolean(startIntent?.isPending()));const [noPeople,setNoPeople]=useState(Boolean(startIntent?.isPending()));
 const [busy,setBusy]=useState(false);const [saving,setSaving]=useState(false);
 const [message,setMessage]=useState('');
 const [decision,setDecision]=useState<IdentificationDecision|null>(record.aiIdentification?.decision||null);
 const controller=useRef<AbortController|null>(null);const mounted=useRef(true);const flight=useRef(false);
 const attemptSeq=useRef(0);
 const activeAttempt=useRef<{seq:number;cancel:(reason:string)=>void}|null>(null);
 const pendingTelemetry=useRef<{seq:number;paintStartedAt:number;finalize:(paint:VisiblePaintResult,visibleAt:number)=>void;done:()=>void}|null>(null);
 const recordIdentity=useRef(`${record.id}\0${record.photo}`);
 const resultRegion=useRef<HTMLDivElement>(null);const focusFirstResult=useRef(Boolean(startIntent?.isPending()));
 useEffect(()=>{
  if(!decision)return;
  if(focusFirstResult.current){
   focusFirstResult.current=false;
   const active=document.activeElement;
   if(!(active instanceof HTMLElement&&active.matches('button,a,input,select,textarea,summary'))){
    resultRegion.current?.focus({preventScroll:true});
    resultRegion.current?.scrollIntoView({block:'nearest',behavior:'auto'});
   }
  }
  const pending=pendingTelemetry.current;
  if(!pending)return;
  pendingTelemetry.current=null;
  const {seq,paintStartedAt,finalize,done}=pending;
  void measureVisiblePaint(()=>resultRegion.current).then(paint=>{
   try{
    if(!mounted.current||attemptSeq.current!==seq)return;
    const finishedAt=monotonicNow();
    finalize({...paint,paintMs:roundDurationMs(finishedAt-paintStartedAt)},finishedAt);
   }finally{
    done();
   }
  });
 },[decision]);
 useEffect(()=>{
  const nextIdentity=`${record.id}\0${record.photo}`;
  if(recordIdentity.current===nextIdentity)return;
  recordIdentity.current=nextIdentity;
  pendingTelemetry.current?.done();
  pendingTelemetry.current=null;
  if(activeAttempt.current){
   activeAttempt.current.cancel('record_changed');
  }else{
   ++attemptSeq.current;
   controller.current?.abort();
   controller.current=null;
   flight.current=false;
   onBusyChange?.(false);
   setBusy(false);
  }
  setSaving(false);
  setMessage('');
  setGroup(record.taxonGroup==='insect'?'insect':'plant');
  setDecision(record.aiIdentification?.decision||null);
  focusFirstResult.current=Boolean(startIntent?.isPending());
 },[record.id,record.photo]);
 useEffect(()=>{
  mounted.current=true;
  const c=new AbortController();
  if(isLocalApp()){setLocalApp(true);void fetch(`${localEndpoint}/capabilities`,{signal:c.signal,credentials:'omit',cache:'no-store'}).then(r=>r.json()).then(raw=>{localCapabilitySchema.parse(raw);setLocalReady(true);if(!cloudConfig.enabled){startIntent?.cancel();setConsent(false);setNoPeople(false);setMode('local');}}).catch(()=>{});}
  return ()=>{
   mounted.current=false;
   pendingTelemetry.current?.done();
   pendingTelemetry.current=null;
   if(activeAttempt.current){
    activeAttempt.current.cancel('unmounted');
   }else{
    ++attemptSeq.current;
    c.abort();
    controller.current?.abort();
    controller.current=null;
    flight.current=false;
    onBusyChange?.(false);
   }
   c.abort();
  };
 },[]);
 useEffect(()=>{
  const c=new AbortController();let active=true;setService({state:'checking'});
  void checkIdentificationService(cloudConfig.enabled?identificationEndpoint:null,c.signal).then(value=>{if(active)setService(value);}).catch(()=>{});
  return()=>{active=false;c.abort();};
 },[probeAttempt]);
 const ready=!record.demo&&(mode==='local'?localReady:Boolean(identificationEndpoint&&cloudConfig.enabled&&groups.includes(group)&&policy));
 async function identify(trigger?:IdentifyTrigger){
  if(!ready||!consent||!noPeople||flight.current)return;
  const entryPath=trigger?.entryPath??'saved_record';
  const clickedAt=trigger?.startedAt??monotonicNow();
  if(mode==='external'&&!navigator.onLine){
   setMessage('오프라인이에요. 연결 후 다시 시도해 주세요.');
   recordAttemptTelemetry({
    attemptId:crypto.randomUUID(),
    entryPath,
    mode,
    taxonGroup:group,
    outcome:'unavailable',
    reason:'offline',
    tabVisible:typeof document!=='undefined'&&document.visibilityState==='visible',
    visibleInViewport:false,
    durations:{
     saveOrReadyMs:roundDurationMs(monotonicNow()-clickedAt),
     authMs:0,
     preparePhotoMs:0,
     requestMs:0,
     paintMs:0,
     totalToVisibleMs:roundDurationMs(monotonicNow()-clickedAt),
    },
   });
   return;
  }
  const attemptId=crypto.randomUUID();
  const seq=++attemptSeq.current;
  const identifyStartedAt=monotonicNow();
  const saveOrReadyMs=roundDurationMs(identifyStartedAt-clickedAt);
  flight.current=true;onBusyChange?.(true);const c=new AbortController();controller.current=c;setBusy(true);setMessage('');setDecision(null);
  let authMs=0,preparePhotoMs=0,requestMs=0;
  let stage:'auth'|'prepare'|'request'|'done'='auth';
  let stageStartedAt=identifyStartedAt;
  let settled=false;
  let telemetryRecorded=false;
  let slowTimer:ReturnType<typeof setTimeout>|undefined;
  let hardTimer:ReturnType<typeof setTimeout>|undefined;

  const isCurrent=()=>mounted.current&&attemptSeq.current===seq&&controller.current===c&&!c.signal.aborted&&!settled;
  const clearTimers=()=>{
   if(slowTimer!==undefined){clearTimeout(slowTimer);slowTimer=undefined;}
   if(hardTimer!==undefined){clearTimeout(hardTimer);hardTimer=undefined;}
  };
  const finalizeStageDuration=()=>{
   const elapsed=roundDurationMs(monotonicNow()-stageStartedAt);
   if(stage==='auth')authMs=elapsed;
   else if(stage==='prepare')preparePhotoMs=elapsed;
   else if(stage==='request')requestMs=elapsed;
   stage='done';
  };
  const recordTerminal=(outcome:AttemptTelemetry['outcome'],reason:string|undefined,paint:{visibleInViewport:boolean;tabVisible:boolean;paintMs:number},visibleAt:number)=>{
   if(telemetryRecorded)return;
   telemetryRecorded=true;
   recordAttemptTelemetry({
    attemptId,
    entryPath,
    mode,
    taxonGroup:group,
    outcome,
    ...(reason?{reason}:{}),
    tabVisible:paint.tabVisible,
    visibleInViewport:paint.visibleInViewport,
    durations:{
     saveOrReadyMs,
     authMs,
     preparePhotoMs,
     requestMs,
     paintMs:paint.paintMs,
     totalToVisibleMs:roundDurationMs(visibleAt-clickedAt),
    },
   });
  };
  const releaseUiLock=()=>{
   if(activeAttempt.current?.seq===seq)activeAttempt.current=null;
   if(controller.current===c){
    controller.current=null;
    flight.current=false;
    onBusyChange?.(false);
    if(mounted.current)setBusy(false);
   }
  };
  const schedulePaintTelemetry=(
   targetSeq:number,
   outcome:AttemptTelemetry['outcome'],
   reason:string|undefined,
  )=>{
   let resolvePaint!:()=>void;
   const paintDone=new Promise<void>(resolve=>{resolvePaint=resolve;});
   pendingTelemetry.current={
    seq:targetSeq,
    paintStartedAt:monotonicNow(),
    finalize:(paint,visibleAt)=>recordTerminal(outcome,reason,paint,visibleAt),
    done:resolvePaint,
   };
   return paintDone;
  };
  const cancelAttempt=(reason:string)=>{
   if(settled)return;
   settled=true;
   clearTimers();
   finalizeStageDuration();
   if(attemptSeq.current<=seq)attemptSeq.current=seq+1;
   pendingTelemetry.current?.done();
   pendingTelemetry.current=null;
   c.abort();
   releaseUiLock();
   const tabVisible=typeof document!=='undefined'&&document.visibilityState==='visible';
   recordTerminal('cancelled',reason,{visibleInViewport:false,tabVisible,paintMs:0},monotonicNow());
  };
  activeAttempt.current={seq,cancel:cancelAttempt};

  // The free identification host sleeps when idle; say so instead of looking stuck.
  slowTimer=setTimeout(()=>{if(isCurrent())setMessage('처음 연결은 30초쯤 걸릴 수 있어요. 사진은 그대로예요.');},8000);
  hardTimer=setTimeout(()=>{
   if(!isCurrent())return;
   settled=true;
   clearTimers();
   finalizeStageDuration();
   const postTimeoutSeq=++attemptSeq.current;
   c.abort();
   releaseUiLock();
   const timeoutDecision:IdentificationDecision={state:'unavailable',reason:'timeout',retryable:true,needsHumanReview:true};
   void schedulePaintTelemetry(postTimeoutSeq,'timeout','timeout');
   setDecision(timeoutDecision);
   setMessage(TIMEOUT_GUIDANCE_MESSAGE);
  },Math.max(1,hardTimeoutMs));

  try{
   let token='';
   if(mode==='external'){const client=await getSupabase();const {session}=await getOrCreateGuestSession(client);token=session.access_token;}
   authMs=roundDurationMs(monotonicNow()-stageStartedAt);
   if(!isCurrent())return;
   stage='prepare';stageStartedAt=monotonicNow();
   const [prefix,encoded]=record.photo.split(',');
   const bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));
   const photo=await preparePhoto(new File([bytes],'observation',{type:prefix.slice(5).split(';')[0]}));
   preparePhotoMs=roundDurationMs(monotonicNow()-stageStartedAt);
   if(!isCurrent())return;
   stage='request';stageStartedAt=monotonicNow();
   const input={requestId:crypto.randomUUID(),observationId:record.id,photo,taxonGroup:group,transmissionConsent:true,noPeople:true};
   const started=performance.now();
   const local=mode==='local'?await requestLocalIdentification(input,c.signal):null;
   const answer=local?null:await requestIdentification(identificationEndpoint!,token,input,c.signal);
   requestMs=roundDurationMs(monotonicNow()-stageStartedAt);
   stage='done';
   if(!isCurrent())return;
   settled=true;
   clearTimers();
   const next=local?.decision||fromGatewayResult(answer!);
   const outcome:AttemptTelemetry['outcome']=next.state==='candidates'?'candidates':next.state==='unavailable'?(next.reason==='timeout'?'timeout':'unavailable'):'abstain';
   const reason=next.state==='candidates'?undefined:next.state==='ancestor'?'ancestor':next.reason;
   const paintDone=schedulePaintTelemetry(seq,outcome,reason);
   setDecision(next);
   const updated={...record,taxonGroup:group,aiIdentification:{decision:next,analyzedAt:new Date().toISOString(),elapsedMs:Math.round(performance.now()-started)}};
   if(draft){
    releaseUiLock();
    await paintDone;
    if(!mounted.current||attemptSeq.current!==seq)return;
    onApplied(updated);
    return;
   }
   await saveObservation(updated,record.updatedAt);
   if(!mounted.current||attemptSeq.current!==seq)return;
   const latest=(await readLibrary()).observations.find(o=>o.id===record.id);
   if(!mounted.current||attemptSeq.current!==seq)return;
   releaseUiLock();
   await paintDone;
   if(!mounted.current||attemptSeq.current!==seq)return;
   if(latest){onApplied(latest);setMessage(local?`이 Mac에서 분석했어요 · ${local.metrics.elapsedMs}ms · 외부 API 비용 $0 (기기 비용 제외)`:'분석 결과를 기록에 보관했어요.');}
  }catch(error){
   if(!isCurrent())return;
   settled=true;
   clearTimers();
   finalizeStageDuration();
   const classified=classifyIdentificationError(error);
   const paintDone=schedulePaintTelemetry(seq,classified.outcome,classified.reason);
   setDecision({state:'unavailable',reason:classified.reason,retryable:true,needsHumanReview:true});
   setMessage(classified.message);
   releaseUiLock();
   await paintDone;
  }
  finally{
   clearTimers();
   if(attemptSeq.current===seq)releaseUiLock();
  }
 }
 const identifyRef=useRef(identify);identifyRef.current=identify;
 useEffect(()=>{
  if(mode==='external'&&ready&&consent&&noPeople&&startIntent?.consume()){
   void identifyRef.current({startedAt:startIntent.startedAt,entryPath:startIntent.entryPath??'quick_capture'});
  }
 },[mode,ready,consent,noPeople,startIntent]);
 async function apply(candidate:IdentificationCandidate){
  if(flight.current||decision?.state!=='candidates')return;flight.current=true;setSaving(true);onBusyChange?.(true);setMessage('');
  try{
   const updated={...candidateDraft(record,candidate),taxonGroup:group};
   if(draft){onApplied(updated);return;}
   await saveObservation(updated,record.updatedAt);
   const latest=(await readLibrary()).observations.find(o=>o.id===record.id);
   if(mounted.current&&latest)onApplied(latest);
  }catch(error){if(mounted.current)setMessage(error instanceof Error?error.message:'후보를 저장하지 못했어요.');}
  finally{flight.current=false;onBusyChange?.(false);if(mounted.current)setSaving(false);}
 }
 async function correctName(name:string,scientificName:string){
  if(flight.current||record.demo||!name.trim())return;flight.current=true;setSaving(true);onBusyChange?.(true);setMessage('');
  try{
   // Keep the original analysis as provenance, but do not retain an old species mapping.
   const updated={...record,species:name.trim(),scientificName:scientificName.trim(),status:'draft' as const,protection:'unknown' as const};
   if(draft){onApplied(updated);setMessage('직접 쓴 이름을 초안에 반영했어요.');return;}
   const saved=await saveObservation(updated,record.updatedAt);
   if(mounted.current){onApplied(saved);setMessage('직접 쓴 이름을 이 기기의 기록에 저장했어요.');}
  }catch(error){if(mounted.current)setMessage(error instanceof Error?error.message:'이름을 저장하지 못했어요.');}
  finally{flight.current=false;onBusyChange?.(false);if(mounted.current)setSaving(false);}
 }
 async function togglePrompt(item:{scientificName:string;koreanName?:string;prompt:string}){
  if(flight.current||record.demo)return;flight.current=true;setSaving(true);onBusyChange?.(true);setMessage('');
  try{
   const nextPrompts=toggleSavedPrompt(record.savedPrompts,item);
   const added=nextPrompts.length>(record.savedPrompts?.length??0);
   const updated={...record,savedPrompts:nextPrompts.length?nextPrompts:undefined};
   const statusMessage=added?'다음 산책 관찰 질문을 저장했어요.':'저장한 관찰 질문에서 뺐어요.';
   if(draft){onApplied(updated);if(mounted.current)setMessage(statusMessage);return;}
   await saveObservation(updated,record.updatedAt);
   const latest=(await readLibrary()).observations.find(o=>o.id===record.id);
   if(mounted.current){if(latest)onApplied(latest);setMessage(statusMessage);}
  }catch(error){if(mounted.current)setMessage(error instanceof Error?error.message:'관찰 질문을 저장하지 못했어요.');}
  finally{flight.current=false;onBusyChange?.(false);if(mounted.current)setSaving(false);}
 }
 const controls=<>
  {localApp&&<label>식별 처리 방식<select value={mode} disabled={busy||saving} onChange={e=>{startIntent?.cancel();setMode(e.target.value as typeof mode);setConsent(false);setNoPeople(false);setDecision(null);setMessage('');}}><option value="local">이 Mac에서 처리 · 실험용</option><option value="external">외부 API</option></select></label>}
  <details><summary>찾을 생물 바꾸기</summary><label>찾을 생물<select value={group} disabled={busy||saving} onChange={e=>{startIntent?.cancel();setGroup(e.target.value as typeof group);setDecision(null);setConsent(false);setNoPeople(false);setMessage('');}}><option value="plant">식물</option><option value="insect">곤충</option></select></label></details>
  {!ready?<div className="m-private-note"><p>{record.demo?'예제 사진은 전송하지 않아요. 직접 촬영한 기록에서 사용해 주세요.':mode==='local'?'이 Mac의 실험용 인식 서버에 연결하지 못했어요. 수동 기록을 계속할 수 있어요.':service.state==='checking'?'서버 연결 중… 처음에는 잠시 걸릴 수 있어요.':service.state==='unconfigured'?'이 배포에는 온라인 식별 연결이 설정되지 않았어요. 사진을 먼저 저장하고 나중에 이름을 확인할 수 있어요.':service.state==='disabled'?'인식 서버 연결 준비 중이에요. 지금은 이름을 직접 기록할 수 있어요.':service.state==='timeout'?'서버 응답이 늦어 연결 확인을 멈췄어요. 사진을 먼저 저장하거나 잠시 뒤 다시 확인해 주세요.':service.state==='invalid'?'식별 서버의 응답이나 사진 처리 안내를 확인할 수 없어 전송을 막았어요. 수동 기록은 계속할 수 있어요.':service.state==='unavailable'?'식별 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요. 사진은 먼저 저장할 수 있어요.':'선택한 생물은 현재 연결된 식별 서비스에서 지원하지 않아요. 이름 없이 저장할 수 있어요.'}</p>{!record.demo&&mode==='external'&&['timeout','invalid','unavailable','disabled'].includes(service.state)&&<button type="button" className="m-secondary" onClick={()=>setProbeAttempt(n=>n+1)}>식별 연결 다시 확인</button>}</div>:<>
   {mode==='local'?<p>이 Mac의 실험용 소형 모델로 분석해요. 사진은 외부 서비스로 보내지 않고 분석 중 메모리에서만 처리해요. GPS는 사용하지 않으며 한국어 이름과 정확도는 검증 중입니다.</p>:<p>사진을 {group==='plant'?'Pl@ntNet':'Kindwise insect.id'}으로 분석해요. GPS·메모는 제외해요. <a href={policy} target="_blank" rel="noreferrer">사진 처리 안내</a></p>}
   <label className="m-identify-check"><input type="checkbox" checked={noPeople} disabled={busy||saving} onChange={e=>{if(!e.target.checked)startIntent?.cancel();setNoPeople(e.target.checked);}}/>인물과 개인정보가 없는 사진입니다</label>
   <label className="m-identify-check"><input type="checkbox" checked={consent} disabled={busy||saving} onChange={e=>{if(!e.target.checked)startIntent?.cancel();setConsent(e.target.checked);}}/>{mode==='local'?'이 Mac에서 사진을 분석하는 데 동의합니다':'사진 전송과 처리 안내에 동의합니다'}</label>
  </>}
  <button type="button" className="m-secondary" disabled={!ready||!consent||!noPeople||busy||saving} onClick={()=>void identify({startedAt:monotonicNow(),entryPath:'saved_record'})}>{busy?<><LoaderCircle className="spin" size={18}/> 이름 후보 찾는 중</>:'이름 후보 찾기'}</button>
  {busy&&<button type="button" className="m-text" onClick={()=>{if(activeAttempt.current){activeAttempt.current.cancel('user_cancelled');}else{++attemptSeq.current;controller.current?.abort();controller.current=null;flight.current=false;onBusyChange?.(false);setBusy(false);}setMessage('대기를 취소했어요. 이미 전송된 사진의 처리는 완료될 수 있어요.');}}>대기 취소</button>}
 </>;
 return <section className="m-identify" aria-labelledby="identify-title">
  <h2 id="identify-title"><Sparkles size={20} aria-hidden="true"/> 바로 확인하기</h2>
  <p>AI가 찾은 이름 후보예요. 확정된 이름은 아니에요.</p>
  {decision&&<div ref={resultRegion} tabIndex={-1} role="region" aria-label="식별 결과"><DecisionResult decision={decision} saving={saving||busy} currentName={record.species} currentScientificName={record.scientificName} savedPrompts={record.savedPrompts} onTogglePrompt={record.demo?undefined:item=>void togglePrompt(item)} onRetake={onRetake} onCorrect={record.demo?undefined:(name,scientificName)=>void correctName(name,scientificName)} onCandidate={(index,koreanName)=>{const taxon=decision.state==='candidates'?decision.candidates[index]:null;if(taxon)void apply({scientificName:taxon.scientificName,commonName:(koreanName||taxon.koreanName||taxon.displayName||'').slice(0,100),score:taxon.score});}}/></div>}
  {decision&&!hideExpertRequest&&<ExpertRequest observationId={record.id} demo={record.demo||draft}/>}
  <p role="status" aria-live="polite">{message}</p>
  {decision?<details><summary>다시 식별하기</summary>{controls}</details>:controls}
  {record.aiAssisted&&<p className="m-private-note">{record.aiIdentification?.decision.state==='candidates'&&record.aiIdentification.decision.candidates.some(candidate=>candidate.scientificName===record.scientificName)?'AI 후보를 반영한 미확정 기록입니다.':'AI를 참고한 미확정 기록입니다.'}</p>}
  {record.aiIdentification&&<details><summary>분석 정보</summary><p className="m-private-note">최근 분석 {record.aiIdentification.elapsedMs}ms · {record.aiIdentification.decision.state==='unavailable'?'연결 실패':record.aiIdentification.decision.provenance.provider} · {draft?'사진과 함께 저장할 분석 결과예요.':'분석 결과를 기기에 보관했어요.'}</p></details>}
 </section>;
}

export function IdentificationChoice({value,onChange,disabled=false,legendHidden=false}:{value:'now'|'tomorrow';onChange:(value:'now'|'tomorrow')=>void;disabled?:boolean;legendHidden?:boolean}){
 return <fieldset className="m-identification-choice" disabled={disabled}><legend className={legendHidden?'m-visually-hidden':undefined}>이름을 알아보는 방식</legend>{([{value:'now',title:'바로 확인하기',description:'이름 후보를 지금 봐요.',Icon:Sparkles},{value:'tomorrow',title:'다음날 확인하기',description:'먼저 예상하고 내일 결과를 봐요.',Icon:MoonStar}] as const).map(choice=><label key={choice.value} className={value===choice.value?'is-selected':''}><input type="radio" name="identification-timing" value={choice.value} checked={value===choice.value} onChange={()=>onChange(choice.value)}/><choice.Icon size={26} strokeWidth={1.6} aria-hidden="true"/><span><strong>{choice.title}</strong><small>{choice.description}</small></span></label>)}</fieldset>;
}
export default function IdentificationPanel(props:Props){
 const [timing,setTiming]=useState<'now'|'tomorrow'>(props.record.identificationTiming||'now');
 const [working,setWorking]=useState(false);
 const [changing,setChanging]=useState(false),[choiceError,setChoiceError]=useState('');
 const tomorrow=Boolean(props.record.discoveryId)||timing==='tomorrow';
 async function choose(value:'now'|'tomorrow'){
  if(changing||working||props.record.discoveryId)return;
  if(value!==timing)props.startIntent?.cancel();
  setChanging(true);props.onBusyChange?.(true);setChoiceError('');
  try{const updated={...props.record,identificationTiming:value};const stored=props.draft?updated:await saveObservation(updated,props.record.updatedAt);setTiming(value);props.onApplied(stored);}
  catch{setChoiceError('선택을 저장하지 못했어요. 다시 시도해 주세요.');}
  finally{setChanging(false);props.onBusyChange?.(false);}
 }
 if(props.record.taxonGroup==='other')return <p className="m-private-note">기타 생명은 아직 이름 찾기를 지원하지 않아요. 이름 없이 기록할 수 있어요.</p>;
 return <>{!props.hideChoice&&<IdentificationChoice value={tomorrow?'tomorrow':'now'} disabled={changing||working||Boolean(props.record.discoveryId)} onChange={value=>void choose(value)}/>}{choiceError&&<p role="alert">{choiceError}</p>}{tomorrow?<DiscoveryPanel {...props} onBusyChange={value=>{setWorking(value);props.onBusyChange?.(value);}}/>:<ImmediateIdentification {...props} onBusyChange={value=>{setWorking(value);props.onBusyChange?.(value);}}/>}</>;
}
