import { speciesProfiles } from '@/lib/species-profiles';
import { getSpeciesStory } from '@/lib/species-stories';
import SpeciesProfile from './SpeciesProfile';

export default function FieldGuide({ offlineState }: { offlineState: 'preparing' | 'ready' | 'unavailable' }) {
  return (
    <section className="field-guide" aria-labelledby="field-guide-heading">
      <p className="field-guide-label">작은 현장 도감 · 3종</p>
      <h2 id="field-guide-heading">연결 없이도 살펴볼 수 있어요</h2>
      <p>우리 곁에서 만날 수 있는 식물 세 종의 특징과 이야기를 담았어요.</p>
      <p className="field-guide-notice">
        이 종 정보는 출처를 바탕으로 작성했으며 전문가 검수 전인 참고 자료예요. 아래 공개 관찰과는 별개예요.
      </p>
      <p className="field-guide-offline" role="status">
        {offlineState === 'ready'
          ? '이 기기에서 오프라인으로 읽을 준비가 되었어요. 출처 원문을 열려면 인터넷이 필요해요.'
          : offlineState === 'preparing'
            ? '오프라인 읽기를 준비하고 있어요. 출처 원문을 열려면 인터넷이 필요해요.'
            : '오프라인 준비를 확인하지 못했어요. 인터넷에 연결된 동안 도감을 읽을 수 있어요.'}
      </p>
      <ul className="field-guide-list">
        {speciesProfiles.map((profile) => {
          const story = getSpeciesStory(profile.scientificName, 'species');
          return (
            <li key={profile.scientificName}>
              <details className="field-guide-entry">
                <summary>
                  <span><strong>{story?.koreanName || profile.scientificName}</strong><i>{profile.scientificName}</i></span>
                  <span className="field-guide-toggle" aria-hidden="true" />
                </summary>
                <div className="field-guide-entry-body">
                  {story?.story && <p>{story.story}</p>}
                  <h3>특징과 기르는 환경</h3>
                  <SpeciesProfile profile={profile} />
                  {Boolean(story?.seasons?.length) && (
                    <>
                      <h3>계절에 따라 살펴보기</h3>
                      <ul>
                        {story?.seasons?.map((season) => (
                          <li key={season.label}><strong>{season.label}</strong> · {season.observation}</li>
                        ))}
                      </ul>
                      <p>시기는 지역과 날씨에 따라 달라질 수 있어요.</p>
                    </>
                  )}
                  {Boolean(story?.sources.length) && (
                    <details className="field-guide-story-sources">
                      <summary>이야기 출처</summary>
                      <ul>
                        {story?.sources.map((source) => (
                          <li key={source.url}>
                            <a href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a>
                            <small>{source.author} · {source.license}</small>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
