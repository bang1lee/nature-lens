'use client';
import { useEffect, useState } from 'react';
import { cloudConfig } from '@/lib/cloud/config';
import { getSupabase } from '@/lib/cloud/client';
import { getSpeciesStory } from '@/lib/species-stories';
import FieldGuide from './FieldGuide';
import PublicSpeciesDetail from './PublicSpeciesDetail';
import './public-species.css';
type Species = { scientific_name: string; observations: number };
const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
export default function PublicSpecies() {
  const [rows, setRows] = useState<Species[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'not-configured'>('loading');
  const [selected, setSelected] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [offlineState, setOfflineState] = useState<'preparing' | 'ready' | 'unavailable'>('preparing');
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('caches' in window) || process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_NATIVE_SHELL === 'true') {
      setOfflineState('unavailable');
      return;
    }
    let active = true;
    const unavailable = () => {
      if (active) setOfflineState((current) => current === 'ready' ? current : 'unavailable');
    };
    const checkReady = async () => {
      if (!navigator.serviceWorker.controller) return;
      try {
        const cached = await caches.match(`${base}/species/`);
        if (active && cached) setOfflineState('ready');
      } catch {
        unavailable();
      }
    };
    const timeout = window.setTimeout(unavailable, 15000);
    navigator.serviceWorker.addEventListener('controllerchange', checkReady);
    void checkReady();
    void navigator.serviceWorker.register(`${base}/sw.js`)
      .then(() => navigator.serviceWorker.ready)
      .then(checkReady)
      .catch(unavailable);
    return () => {
      active = false;
      window.clearTimeout(timeout);
      navigator.serviceWorker.removeEventListener('controllerchange', checkReady);
    };
  }, []);
  useEffect(() => {
    const name = new URLSearchParams(window.location.search).get('name') || '';
    setSelected(name);
    let active = true;
    void (async () => {
      try {
        if (!cloudConfig.enabled) {
          if (active) setState('not-configured');
          return;
        }
        const client = await getSupabase();
        const query = client.from('public_species_summary').select('scientific_name,observations');
        const { data, error } = await (name
          ? query.eq('scientific_name', name)
          : query.order('scientific_name').limit(500));
        if (error) throw error;
        if (active) {
          setRows(
            (data ?? []).filter(
              (r): r is Species =>
                typeof r.scientific_name === 'string' &&
                Number.isInteger(r.observations) &&
                r.observations > 0,
            ),
          );
          setState('ready');
        }
      } catch {
        if (active) setState('error');
      }
    })();
    return () => {
      active = false;
    };
  }, [attempt]);
  const species = rows.find((r) => r.scientific_name === selected);
  const story = species ? getSpeciesStory(species.scientific_name, 'species') : undefined;
  return (
    <main id="main" className="public-species">
      <a className="public-species-back" href={`${base}/mobile/`}>← 관찰실로</a>
      <h1>{selected ? '함께 확인한 종 상세' : '우리 곁의 식물'}</h1>
      {!selected && <FieldGuide offlineState={offlineState} />}
      <section className="public-observations" aria-labelledby="public-observations-heading">
        <h2 id="public-observations-heading">함께 확인한 종</h2>
        <p>
          전문가가 확인하고 공개에 동의한 관찰을 종별로 모았어요. 위치와 개인 기록은 표시하지
          않습니다.
        </p>
      {state === 'loading' ? (
        <p role="status">목록을 불러오는 중이에요.</p>
      ) : state === 'not-configured' ? (
        <p role="status">공개 관찰을 연결할 서버 설정이 준비되지 않았어요.</p>
      ) : state === 'error' ? (
        <div>
          <p role="status">공개 관찰 목록을 불러오지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.</p>
          <button className="public-species-retry" type="button" onClick={() => { setState('loading'); setAttempt((current) => current + 1); }}>다시 불러오기</button>
        </div>
      ) : selected ? (
        species ? (
          <>
            <a href={`${base}/species/`}>← 종 목록</a>
            <PublicSpeciesDetail
              scientificName={species.scientific_name}
              observations={species.observations}
              story={story}
            />
          </>
        ) : (
          <p>
            공개된 확인 기록이 없거나 철회된 종이에요. <a href={`${base}/species/`}>목록 보기</a>
          </p>
        )
      ) : rows.length ? (
        <ul>
          {rows.map((r) => (
            <li key={r.scientific_name}>
              <a href={`${base}/species/?name=${encodeURIComponent(r.scientific_name)}`}>
                <i>{r.scientific_name}</i>
              </a>{' '}
              · 관찰 {r.observations}건
            </li>
          ))}
        </ul>
      ) : (
        <p>아직 공개된 전문가 확인 기록이 없어요.</p>
      )}
      {selected && (state === 'not-configured' || state === 'error') && (
        <p><a href={`${base}/species/`}>현장 도감과 종 목록 보기</a></p>
      )}
      </section>
    </main>
  );
}
