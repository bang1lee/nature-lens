'use client';
import { useEffect, useState } from 'react';
import { cloudConfig } from '@/lib/cloud/config';
import { getSupabase } from '@/lib/cloud/client';
import { listHomepageStories, type HomepageStory } from '@/lib/homepage-stories';
import './homepage-stories.css';

export default function HomepageStories() {
  const [stories, setStories] = useState<HomepageStory[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const items = cloudConfig.enabled ? await listHomepageStories(await getSupabase()) : [];
        if (active) setStories(items);
      } catch {
        if (active) setFailed(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [attempt]);

  return (
    <main id="main" className="home-stories">
      <h1>자연 이야기</h1>
      {failed ? (
        <div className="home-stories-note">
          <p role="status">이야기를 불러오지 못했어요.</p>
          <button type="button" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>
            다시 불러오기
          </button>
        </div>
      ) : stories === null ? (
        <p className="home-stories-note" role="status">이야기를 불러오는 중이에요.</p>
      ) : stories.length === 0 ? (
        <p className="home-stories-note">첫 이야기를 준비하고 있어요.</p>
      ) : (
        <ul>
          {stories.map((story) => (
            <li key={`${story.kind}-${story.id}`}>
              <article className={`home-story home-story-${story.kind}`}>
                {story.kind === 'observation' ? (
                  <>
                    <img src={story.photo} alt={`${story.koreanName} 관찰 사진`} loading="lazy" />
                    <div className="home-story-copy">
                      <h2>{story.koreanName}</h2>
                      <i lang="la">{story.scientificName}</i>
                      <p className="home-story-by">
                        <span>전문가 확인</span> {story.authorName} ·{' '}
                        <time dateTime={story.observedOn}>{story.observedOn.replaceAll('-', '. ')}</time>
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="home-story-copy">
                    <h2>{story.title}</h2>
                    <small>{story.koreanName} · <i lang="la">{story.scientificName}</i></small>
                    <p className="home-story-body">{story.body}</p>
                    <p className="home-story-by"><span>연구팀 글</span> {story.authorName}</p>
                    <p className="home-story-sources">
                      출처{' '}
                      {story.sources.map((source) => (
                        <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">
                          {source.title}
                        </a>
                      ))}
                    </p>
                  </div>
                )}
              </article>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
