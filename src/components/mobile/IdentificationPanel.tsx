'use client';
import ToggleButton from '../ToggleButton';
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
import {persistToggledPrompt} from '../../lib/species-insights';
import DiscoveryPanel from './DiscoveryPanel';
import {preparePhoto} from '../../lib/image';
import ExpertRequest from './ExpertRequest';
import {
  DEFAULT_HARD_TIMEOUT_MS,
  TIMEOUT_GUIDANCE_MESSAGE,
  createAttemptTracker,
  monotonicNow,
  recordOfflineAttemptTelemetry,
  type AttemptTelemetry,
  type AttemptTracker,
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
 const mounted=useRef(true);const flight=useRef(false);
 const onBusyChangeRef=useRef(onBusyChange);onBusyChangeRef.current=onBusyChange;
 const trackerRef=useRef<AttemptTracker|null>(null);
 if(!trackerRef.current){
  trackerRef.current=createAttemptTracker({
   onBusyChange:(nextBusy)=>{
    if(!nextBusy)flight.current=false;
    onBusyChangeRef.current?.(nextBusy);
    if(mounted.current)setBusy(nextBusy);
   },
   onSlow:()=>{
    if(mounted.current)setMessage('처음 연결은 30초쯤 걸릴 수 있어요. 사진은 그대로예요.');
   },
   onTimeout:()=>{
    if(!mounted.current)return;
    setDecision({state:'unavailable',reason:'timeout',retryable:true,needsHumanReview:true});
    setMessage(TIMEOUT_GUIDANCE_MESSAGE);
   },
  });
 }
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
  trackerRef.current?.flushPaint(()=>resultRegion.current);
 },[decision]);
 useEffect(()=>{
  const nextIdentity=`${record.id}\0${record.photo}`;
  if(recordIdentity.current===nextIdentity)return;
  recordIdentity.current=nextIdentity;
  trackerRef.current?.handleRecordChanged();
  setSaving(false);
  setMessage('');
  setGroup(record.taxonGroup==='insect'?'insect':'plant');
  setDecision(record.aiIdentification?.decision||null);
  focusFirstResult.current=Boolean(startIntent?.isPending());
 },[record.id,record.photo]);
 useEffect(()=>{
  mounted.current=true;
  trackerRef.current?.mount();
  const c=new AbortController();
  if(isLocalApp()){setLocalApp(true);void fetch(`${localEndpoint}/capabilities`,{signal:c.signal,credentials:'omit',cache:'no-store'}).then(r=>r.json()).then(raw=>{localCapabilitySchema.parse(raw);setLocalReady(true);if(!cloudConfig.enabled){startIntent?.cancel();setConsent(false);setNoPeople(false);setMode('local');}}).catch(()=>{});}
  return ()=>{
   mounted.current=false;
   trackerRef.current?.unmount();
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
   recordOfflineAttemptTelemetry({clickedAt,entryPath,mode,taxonGroup:group});
   return;
  }
  flight.current=true;setMessage('');setDecision(null);
  const attempt=trackerRef.current!.beginAttempt({
   clickedAt,
   entryPath,
   mode,
   taxonGroup:group,
   hardTimeoutMs,
  });

  try{
   let token='';
   if(mode==='external'){const client=await getSupabase();const {session}=await getOrCreateGuestSession(client);token=session.access_token;}
   if(!attempt.isFlightValid())return;
   attempt.advanceStage('prepare');
   const [prefix,encoded]=record.photo.split(',');
   const bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));
   const photo=await preparePhoto(new File([bytes],'observation',{type:prefix.slice(5).split(';')[0]}));
   if(!attempt.isFlightValid())return;
   attempt.advanceStage('request');
   const input={requestId:crypto.randomUUID(),observationId:record.id,photo,taxonGroup:group,transmissionConsent:true,noPeople:true};
   const started=performance.now();
   const local=mode==='local'?await requestLocalIdentification(input,attempt.signal):null;
   const answer=local?null:await requestIdentification(identificationEndpoint!,token,input,attempt.signal);
   if(!attempt.markNetworkSettled())return;

   const next=local?.decision||fromGatewayResult(answer!);
   const outcome:AttemptTelemetry['outcome']=next.state==='candidates'?'candidates':next.state==='unavailable'?(next.reason==='timeout'?'timeout':'unavailable'):'abstain';
   const reason=next.state==='candidates'?undefined:next.state==='ancestor'?'ancestor':next.reason;
   const updated:Observation={...record,taxonGroup:group,aiIdentification:{decision:next,analyzedAt:new Date().toISOString(),elapsedMs:Math.round(performance.now()-started)}};
   if(draft){
    attempt.releaseLock();
    const paintDone=attempt.schedulePaint(outcome,reason);
    setDecision(next);
    await paintDone;
    if(!attempt.isCommitValid())return;
    attempt.markCompleted();
    onApplied(updated);
    return;
   }
   try{
    await saveObservation(updated,record.updatedAt);
    if(!attempt.isCommitValid())return;
    const latest=(await readLibrary()).observations.find(o=>o.id===record.id);
    if(!attempt.isCommitValid())return;
    attempt.releaseLock();
    const paintDone=attempt.schedulePaint(outcome,reason);
    setDecision(next);
    await paintDone;
    if(!attempt.isCommitValid())return;
    attempt.markCompleted();
    if(latest){onApplied(latest);setMessage(local?`이 Mac에서 분석했어요 · ${local.metrics.elapsedMs}ms · 외부 API 비용 $0 (기기 비용 제외)`:'분석 결과를 기록에 보관했어요.');}
   }catch(saveError){
    if(!attempt.isCommitValid())return;
    attempt.markCompleted();
    setMessage(saveError instanceof Error?saveError.message:'분석 결과를 저장하지 못했어요.');
   }
  }catch(error){
   const failure=attempt.failWithError(error);
   if(!failure)return;
   setDecision({state:'unavailable',reason:failure.classified.reason,retryable:true,needsHumanReview:true});
   setMessage(failure.classified.message);
   await failure.paintDone;
   if(attempt.isCommitValid())attempt.markCompleted();
  }finally{
   attempt.dispose();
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
   const result=await persistToggledPrompt(record,item,{draft});
   if(mounted.current){onApplied(result.record);setMessage(result.statusMessage);}
  }catch(error){if(mounted.current)setMessage(error instanceof Error?error.message:'관찰 질문을 저장하지 못했어요.');}
  finally{flight.current=false;onBusyChange?.(false);if(mounted.current)setSaving(false);}
 }
 const controls=<>
  {localApp&&<label>식별 처리 방식<select value={mode} disabled={busy||saving} onChange={e=>{startIntent?.cancel();setMode(e.target.value as typeof mode);setConsent(false);setNoPeople(false);setDecision(null);setMessage('');}}><option value="local">이 Mac에서 처리 · 실험용</option><option value="external">외부 API</option></select></label>}
  <details><summary>찾을 생물 바꾸기</summary><label>찾을 생물<select value={group} disabled={busy||saving} onChange={e=>{startIntent?.cancel();setGroup(e.target.value as typeof group);setDecision(null);setConsent(false);setNoPeople(false);setMessage('');}}><option value="plant">식물</option><option value="insect">곤충</option></select></label></details>
  {!ready?<div className="m-private-note"><p>{record.demo?'예제 사진은 전송하지 않아요. 직접 촬영한 기록에서 사용해 주세요.':mode==='local'?'이 Mac의 실험용 인식 서버에 연결하지 못했어요. 수동 기록을 계속할 수 있어요.':service.state==='checking'?'서버 연결 중… 처음에는 잠시 걸릴 수 있어요.':service.state==='unconfigured'?'이 배포에는 온라인 식별 연결이 설정되지 않았어요. 사진을 먼저 저장하고 나중에 이름을 확인할 수 있어요.':service.state==='disabled'?'인식 서버 연결 준비 중이에요. 지금은 이름을 직접 기록할 수 있어요.':service.state==='timeout'?'서버 응답이 늦어 연결 확인을 멈췄어요. 사진을 먼저 저장하거나 잠시 뒤 다시 확인해 주세요.':service.state==='invalid'?'식별 서버의 응답이나 사진 처리 안내를 확인할 수 없어 전송을 막았어요. 수동 기록은 계속할 수 있어요.':service.state==='unavailable'?'식별 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요. 사진은 먼저 저장할 수 있어요.':'선택한 생물은 현재 연결된 식별 서비스에서 지원하지 않아요. 이름 없이 저장할 수 있어요.'}</p>{!record.demo&&mode==='external'&&['timeout','invalid','unavailable','disabled'].includes(service.state)&&<button type="button" className="m-secondary" onClick={()=>setProbeAttempt(n=>n+1)}>식별 연결 다시 확인</button>}</div>:<>
   {mode==='local'?<p>이 Mac의 실험용 소형 모델로 분석해요. 사진은 외부 서비스로 보내지 않고 분석 중 메모리에서만 처리해요. GPS는 사용하지 않으며 한국어 이름과 정확도는 검증 중입니다.</p>:<p>사진을 {group==='plant'?'Pl@ntNet':'Kindwise insect.id'}으로 분석해요. GPS·메모는 제외해요. <a href={policy} target="_blank" rel="noreferrer">사진 처리 안내</a></p>}
   <ToggleButton
     pressed={noPeople}
     disabled={busy || saving}
     onPressedChange={pressed => {
       if (!pressed) startIntent?.cancel();
       setNoPeople(pressed);
     }}
   >
     인물과 개인정보가 없는 사진입니다
   </ToggleButton>
   <ToggleButton
     pressed={consent}
     disabled={busy || saving}
     onPressedChange={pressed => {
       if (!pressed) startIntent?.cancel();
       setConsent(pressed);
     }}
   >
     {mode==='local'?'이 Mac에서 사진을 분석하는 데 동의합니다':'사진 전송과 처리 안내에 동의합니다'}
   </ToggleButton>
  </>}
  <button type="button" className="m-secondary" disabled={!ready||!consent||!noPeople||busy||saving} onClick={()=>void identify({startedAt:monotonicNow(),entryPath:'saved_record'})}>{busy?<><LoaderCircle className="spin" size={18}/> 이름 후보 찾는 중</>:'이름 후보 찾기'}</button>
  {busy&&<button type="button" className="m-text" onClick={()=>{trackerRef.current?.cancelActive('user_cancelled');setMessage('대기를 취소했어요. 이미 전송된 사진의 처리는 완료될 수 있어요.');}}>대기 취소</button>}
 </>;
 return <section className="m-identify" aria-labelledby="identify-title">
  <h2 id="identify-title"><Sparkles size={20} aria-hidden="true"/> 바로 확인하기</h2>
  <p>AI가 찾은 이름 후보예요. 확정된 이름은 아니에요.</p>
  {decision&&<div ref={resultRegion} tabIndex={-1} role="region" aria-label="식별 결과"><DecisionResult decision={decision} demo={record.demo} saving={saving||busy} currentName={record.species} currentScientificName={record.scientificName} savedPrompts={record.savedPrompts} onTogglePrompt={record.demo?undefined:item=>void togglePrompt(item)} onRetake={record.demo?undefined:onRetake} onCorrect={record.demo?undefined:(name,scientificName)=>void correctName(name,scientificName)} onCandidate={record.demo?undefined:(index,koreanName)=>{const taxon=decision.state==='candidates'?decision.candidates[index]:null;if(taxon)void apply({scientificName:taxon.scientificName,commonName:(koreanName||taxon.koreanName||taxon.displayName||'').slice(0,100),score:taxon.score});}}/></div>}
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
