import type { Observation } from '@/lib/domain';
import { phaseLabels, seasonalTrend } from '@/lib/seasonal-trend';

export default function SeasonalTrend({ records, scientificName }: {
  records: Observation[]; scientificName: string;
}) {
  const samples = seasonalTrend(records, scientificName);
  const months = Array.from({ length: 12 }, (_, i) => samples.filter((s) => s.month === i + 1));
  const max = Math.max(1, ...months.map((m) => m.length));
  return (
    <section className="m-field-notes" aria-label="이 종의 내 계절 관찰">
      <h2>이 종의 내 계절 관찰</h2>
      <p>이 기기에서 같은 학명으로 기록하고 직접 단계를 선택한 관찰만 모아요. 이름이 미확정일 수 있어요.</p>
      {samples.length ? <>
        <figure className="m-phase-chart">
          <figcaption>월별 관찰 횟수 · 총 {samples.length}건</figcaption>
          <div className="m-phase-columns" aria-hidden="true">
            {months.map((entries, i) => <div key={i}>
              <small>{entries.length || '–'}</small>
              <span style={{ height: `${entries.length / max * 3.5}rem` }} />
              <small>{i + 1}월</small>
            </div>)}
          </div>
        </figure>
        <p>여러 해의 기록을 합쳤어요. 빈 달은 기록이 없는 달이에요.</p>
        {months.map((entries, i) => entries.length > 0 && (
          <details key={i} className="m-phase-samples">
            <summary>{i + 1}월 · {entries.length}건</summary>
            <ul>{entries.map((sample, index) => (
              <li key={index}><time dateTime={sample.date}>{sample.date}</time> · {phaseLabels[sample.phase]}</li>
            ))}</ul>
          </details>
        ))}
      </> : <p>아직 생장 단계를 직접 선택한 관찰이 없어요. 관찰 상태에서 꽃봉오리, 꽃 또는 열매를 기록해 보세요.</p>}
    </section>
  );
}
