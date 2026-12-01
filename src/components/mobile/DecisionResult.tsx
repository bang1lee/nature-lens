'use client';
import {useState} from 'react';
import {Camera} from 'lucide-react';
import type {IdentificationDecision} from '../../lib/ai/decision';
import type {SavedObservationPrompt} from '../../lib/domain';
import {
  getSpeciesInsight,
  groupInsightFacts,
  hasSavedPrompt,
  type ObservationPromptInput,
} from '../../lib/species-insights';
import {getSpeciesProfile} from '../../lib/species-profiles';
import {getSpeciesStory} from '../../lib/species-stories';
import {TaxonDetails,useTaxonInfo} from './TaxonCard';
import './decision-result.css';
import SpeciesStory from './SpeciesStory';

const abstainText={provider_no_match:'사진에서 뚜렷한 후보를 찾지 못했어요.',insufficient_evidence:'이름을 좁히기에는 근거가 부족해요.',poor_photo:'흔들림이나 어두운 부분 때문에 특징을 보기 어려워요.',multiple_subjects:'여러 생물이 보여요. 한 대상에 가까이 다가가 찍어 주세요.',out_of_scope:'현재 지원하는 생물 범위에서 찾기 어려워요.'};
const unavailableText={network:'인터넷 연결을 확인한 뒤 다시 시도해 주세요.',timeout:'응답이 늦어 요청을 중단했어요.',not_configured:'이름 찾기 연결을 준비하고 있어요.',unauthorized:'로그인이 필요하거나 세션이 만료됐어요.',quota:'현재 이용 한도에 도달했어요.',invalid_response:'응답 형식을 확인하지 못했어요.'};
export const decisionDemos:Record<IdentificationDecision['state'],IdentificationDecision>={
 candidates:{state:'candidates',needsHumanReview:true,provenance:{provider:'화면 시연',modelVersion:'mock-v1',policyVersion:'demo'},candidates:[{scientificName:'Pinus densiflora',koreanName:'소나무',taxonId:null,rank:'species',score:.78,scoreMeaning:'uncalibrated'},{scientificName:'Pinus thunbergii',koreanName:'곰솔',taxonId:null,rank:'species',score:.61,scoreMeaning:'uncalibrated'}]},
 ancestor:{state:'ancestor',needsHumanReview:true,provenance:{provider:'화면 시연',modelVersion:'mock-v1',policyVersion:'demo'},taxon:{scientificName:'Pinus',koreanName:'소나무속',taxonId:null,rank:'genus',score:.8,scoreMeaning:'uncalibrated'}},
 abstain:{state:'abstain',needsHumanReview:true,provenance:{provider:'화면 시연',modelVersion:'mock-v1',policyVersion:'demo'},reason:'insufficient_evidence'},
 unavailable:{state:'unavailable',needsHumanReview:true,reason:'not_configured',retryable:false},
};
type Candidate=Extract<IdentificationDecision,{state:'candidates'}>['candidates'][number];
type CandidateAction=(index:number,koreanName?:string)=>void;
type NameCorrection=(name:string,scientificName:string)=>void;
export type PromptToggleAction=(prompt:ObservationPromptInput)=>void|Promise<void>;

// These are exact catalog lookups, not a genus fallback or a claim that the candidate is correct.
// Gateway results have rank "unknown" even when their name exactly matches a catalog entry.
function candidateSources(candidate:Candidate){
 if(candidate.rank!=='species'&&candidate.rank!=='unknown')return {story:undefined,profile:undefined,insight:undefined};
 return {
  story:getSpeciesStory(candidate.scientificName,'species'),
  profile:getSpeciesProfile(candidate.scientificName,'species'),
  insight:getSpeciesInsight(candidate.scientificName,'species'),
 };
}
function distinctCandidates(candidates:Candidate[]){
 const seen=new Set<string>();
 return candidates.flatMap((candidate,index)=>{
  const name=candidate.scientificName.trim().replace(/\s+/g,' ').toLowerCase();
  if(seen.has(name))return [];
  seen.add(name);
  return [{candidate,index}];
 });
}
// Wording for the provider's similarity score. It is not a probability of being correct.
function strength(score:number){return score>=.6?'사진과 많이 닮았어요':score>=.35?'사진과 어느 정도 닮았어요':'닮은 정도가 낮아요 · 다른 각도 사진을 더하면 좋아요';}
function CandidateOption({
 candidate,
 index,
 primary,
 demo,
 saving,
 onCandidate,
 savedPrompts,
 onTogglePrompt,
}:{
 candidate:Candidate;
 index:number;
 primary:boolean;
 demo:boolean;
 saving:boolean;
 onCandidate?:CandidateAction;
 savedPrompts:readonly SavedObservationPrompt[];
 onTogglePrompt?:PromptToggleAction;
}){
 const lookup=useTaxonInfo(demo?null:candidate.scientificName);
 const {story,profile,insight}=candidateSources(candidate);
 const groupedInsights=insight?groupInsightFacts(insight):[];
 const promptSaved=insight?hasSavedPrompt(savedPrompts,{scientificName:insight.scientificName,prompt:insight.nextObservation}):false;
 const korean=(lookup.info?.level==='species'?lookup.info.koreanName:null)??candidate.koreanName??(primary?null:story?.koreanName)??null;
 const name=korean||candidate.displayName||candidate.scientificName;
 const observations=[story?.fact,story?.story].filter((value):value is string=>Boolean(value));
 const hasFeatures=Boolean(profile?.facts.length||observations.length||story?.seasons?.length);
 return <li className="nl-comparison-candidate">
  <div><strong>{name}</strong>{name!==candidate.scientificName&&<><br/><i>{candidate.scientificName}</i></>}</div>
  {!korean&&primary&&<small>{lookup.state==='loading'?'한국어 이름 찾는 중…':'한국어 이름 미확인'}</small>}
  <small className="nl-strength">후보 점수 {Math.round(candidate.score*100)} / 100</small>
  {!demo&&onCandidate&&<button type="button" aria-label={`${name} 이름을 미확정 초안에 반영`} disabled={saving} onClick={()=>onCandidate(index,korean??undefined)}>이 이름으로 기록하기</button>}
  {insight&&<p className="nl-field-clue"><strong>눈앞의 단서</strong> {insight.firstClue}</p>}
  <details className="nl-candidate-evidence"><summary aria-label={`${name}의 특징과 출처 보기`}>특징과 출처 보기</summary>
   <p>{strength(candidate.score)}</p>
   {primary&&(story||profile)?<SpeciesStory scientificName={candidate.scientificName} rank="species" showInsights={false}/>:<>
    {profile?.facts.length?<dl>{profile.facts.map(fact=><div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>:<>
     {observations.map(observation=><p key={observation}>{observation}</p>)}
     {story?.seasons?.map(season=><p key={season.label}><strong>{season.label}</strong> {season.observation}</p>)}
    </>}
    {!hasFeatures&&<p>이 후보와 정확히 일치하는 비교 특징 자료가 아직 없어요.</p>}
    {hasFeatures&&(profile?.sources.length||story?.sources.length)?<details className="nl-comparison-sources"><summary>특징 출처</summary>{(profile?.facts.length?profile.sources:story?.sources??[]).map(source=><a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a>)}</details>:null}
    {story?.designation&&<p>지정 정보: <a href={story.designation.url} target="_blank" rel="noreferrer">생태계교란 생물 지정 고시 ↗</a></p>}
    {story?.caution&&<p>주의 자료: <a href={story.caution.url} target="_blank" rel="noreferrer">{story.caution.source} ↗</a></p>}
   </>}
   {insight&&(
    <details className="nl-more-insights">
     <summary>식물 더보기 (생김새·살아가는 법·분류)</summary>
     <div className="nl-more-insights-body">
      <p className="nl-insights-notice">출처를 확인한 참고 자료예요. 전문가 검수 전이며 관찰지 환경에 따라 다를 수 있어요.</p>
      {groupedInsights.map(category=>(
       <details key={category.key} className="nl-insight-category">
        <summary>
         <strong>{category.title}</strong>
         <span>{category.lead}</span>
        </summary>
        {category.items.length>0&&(
         <dl className="nl-insight-facts">
          {category.items.map(item=>(
           <div key={item.field}>
            <dt>{item.label}</dt>
            <dd>
             <span>{item.displayValue}</span>
             <small>
              적용 범위: {item.scope} ·{' '}
              <a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.sourceName} ↗</a>
             </small>
            </dd>
           </div>
          ))}
         </dl>
        )}
        {category.taxonomy&&(
         <div className="nl-insight-taxonomy">
          <p><strong>{category.taxonomy.summary}</strong> · {category.taxonomy.description}</p>
          <ol aria-label="Kew 분류 단계">
           {category.taxonomy.steps.map(step=>(
            <li key={step.rankLabel}>
             <strong>{step.rankLabel}</strong> <i>{step.taxon}</i> <small>{step.note}</small>
            </li>
           ))}
          </ol>
          <small>
           적용 범위: {category.taxonomy.scope} ·{' '}
           <a href={category.taxonomy.sourceUrl} target="_blank" rel="noreferrer">{category.taxonomy.sourceName} ↗</a>
          </small>
         </div>
        )}
       </details>
      ))}
      <div className="nl-next-observation">
       <p><strong>다음에 관찰하기</strong> {insight.nextObservation}</p>
       {!demo&&onTogglePrompt&&(
        <button
         type="button"
         aria-pressed={promptSaved}
         disabled={saving}
         onClick={()=>onTogglePrompt({
          scientificName:insight.scientificName,
          koreanName:insight.koreanName,
          prompt:insight.nextObservation,
         })}
        >
         {promptSaved?'저장한 관찰 질문에서 빼기':'이 관찰 질문 저장하기'}
        </button>
       )}
      </div>
     </div>
    </details>
   )}
   {!story?.caution&&<p className="nl-comparison-absence">이 후보에 연결된 주의 자료가 아직 없어요.</p>}
   <TaxonDetails lookup={lookup}/>
  </details>
 </li>;
}
function CorrectName({currentName,saving,onCorrect}:{currentName:string;saving:boolean;onCorrect:NameCorrection}){
 const [name,setName]=useState(currentName);
 const [scientificName,setScientificName]=useState('');
 return <details className="nl-name-correction"><summary>이름 직접 수정하기</summary>
  <form onSubmit={event=>{event.preventDefault();if(name.trim())onCorrect(name.trim(),scientificName.trim());}}>
   <label>직접 기록할 이름<input value={name} onChange={event=>setName(event.target.value)} maxLength={100} required disabled={saving}/></label>
   <label>확인한 학명 <span>선택</span><input value={scientificName} onChange={event=>setScientificName(event.target.value)} maxLength={140} disabled={saving}/></label>
   <p>학명을 비워 두면 기존 학명은 지워져요. 이름을 바꿔도 기존 분석 결과는 그대로예요.</p>
   <button type="submit" disabled={saving||!name.trim()}>직접 쓴 이름으로 기록하기</button>
  </form>
 </details>;
}
export default function DecisionResult({
 decision,
 demo=false,
 saving=false,
 onCandidate,
 onCorrect,
 currentName='',
 currentScientificName='',
 onRetake,
 savedPrompts=[],
 onTogglePrompt,
}:{
 decision:IdentificationDecision;
 demo?:boolean;
 saving?:boolean;
 onCandidate?:CandidateAction;
 onCorrect?:NameCorrection;
 currentName?:string;
 currentScientificName?:string;
 onRetake?:()=>void;
 savedPrompts?:readonly SavedObservationPrompt[];
 onTogglePrompt?:PromptToggleAction;
}){
 const retake=!demo&&onRetake?<button type="button" disabled={saving} onClick={onRetake}><Camera size={18} aria-hidden="true"/> 다른 각도 사진 추가</button>:null;
 const candidates=decision.state==='candidates'?distinctCandidates(decision.candidates):[];
 const candidateList=<ul className="nl-comparison-list">{candidates.map(({candidate,index},position)=><CandidateOption key={index} candidate={candidate} index={index} primary={position===0} demo={demo} saving={saving} onCandidate={onCandidate} savedPrompts={savedPrompts} onTogglePrompt={onTogglePrompt}/>)}</ul>;
 return <div className="nl-decision" aria-live="polite" aria-atomic="true">
  <span className="nl-decision-label">{demo?'화면 시연 · 실제 분석 아님':'AI 보조 · 전문가 미검수'}</span>
  {decision.state==='candidates'&&<><h3>이런 생물일 수 있어요</h3>
   {candidates.length>1?<section className="nl-candidate-comparison" aria-label="후보 특징 비교"><h4>후보 특징 비교하기</h4>{candidateList}</section>:candidateList}
   <p>후보 점수는 유사도 지표이며 정답 확률이 아니에요.</p>
   {candidates.length>1&&<p>각 후보가 맞을 때 참고할 수 있는 특징이에요. 사진 속 모습과 비교해 보세요.</p>}
   <p>전체 모습과 특징이 보이는 가까운 사진 등 다른 각도도 함께 살펴보세요.</p>{retake}
  </>}
  {decision.state==='ancestor'&&<><h3>아직 정확한 종은 알 수 없어요</h3><p><strong>{decision.taxon.koreanName||decision.taxon.scientificName}</strong> 수준의 분류만 제안할 수 있어요. 종 이름이 확정된 결과가 아닙니다.</p><p>다른 각도 사진이 필요해요. 잎의 앞뒷면과 전체 모습을 담아 주세요.</p>{retake}</>}
  {decision.state==='abstain'&&<><h3>다른 각도 사진이 필요해요</h3><p>{abstainText[decision.reason]}</p>{retake}</>}
  {decision.state==='unavailable'&&<><h3>지금은 식별을 사용할 수 없어요</h3><p>{unavailableText[decision.reason]}</p><p>이름을 몰라도 사진과 관찰 기록은 남길 수 있어요.</p></>}
  {!demo&&onCorrect&&<CorrectName key={`${currentName}\0${currentScientificName}`} currentName={currentName} saving={saving} onCorrect={onCorrect}/>}
  <p className="nl-decision-note">{demo?'시연 결과는 저장하거나 기록에 적용할 수 없어요.':'먹거나 약으로 써도 되는지 판단하는 데 사용하지 마세요.'}</p>
  {!demo && (decision.state === 'candidates' || decision.state === 'ancestor') && <p className="nl-decision-note">사진만으로는 식물의 안전성을 확인하기 어려워요. 주의 정보는 공인 자료를 확인한 일부 종에만 표시해요.</p>}
  {'provenance' in decision&&<details><summary>분석 출처</summary><small>{decision.provenance.provider} · {decision.provenance.modelVersion}</small></details>}
 </div>;
}
