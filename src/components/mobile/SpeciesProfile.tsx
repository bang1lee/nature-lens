import type { SpeciesProfile as SpeciesProfileData } from '../../lib/species-profiles';
import './species-profile.css';

export default function SpeciesProfile({ profile }: { profile?: SpeciesProfileData }) {
  if (!profile) {
    return <p>아직 출처를 확인한 특징·자생 범위·기르기 정보가 없어요.</p>;
  }

  return (
    <div className="nl-species-profile">
      <dl className="nl-species-facts" aria-label="식물의 특징">
        {profile.facts.map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>
      <p>
        <strong>자생 범위</strong> {profile.nativeRange}
        <small>종의 자연 분포를 넓게 나타낸 것으로, 이 관찰의 위치가 아니에요.</small>
      </p>
      <p>
        <strong>기르는 환경</strong> {profile.care}
      </p>
      <details className="nl-profile-sources">
        <summary>기본 정보 출처</summary>
        <ul>
          {profile.sources.map((source) => (
            <li key={source.url}>
              <a href={source.url} target="_blank" rel="noreferrer">
                {source.title} ↗
              </a>
              <small>{source.attribution}</small>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
