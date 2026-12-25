import { WeekReader } from './WeekReader';
import './yearbook.css';

export const metadata = {
  title: '함께 만드는 한 해 도감 | 네이처렌즈',
  description: '벚나무 한 그루를 매주 관찰하고 서로의 기록을 잇는 가상 도감입니다.',
};

const base = process.env.NEXT_PUBLIC_BASE_PATH || '';

export default function YearbookPage() {
  return (
    <main id="main" className="annual-book">
      <header>
        {process.env.NL_YEARBOOK === '1' ? (
          <a href="/">← 한 해 도감으로</a>
        ) : (
          <a href={base + '/lens/?tab=vault'}>← 식물 기록함</a>
        )}
        <span>네이처렌즈 &nbsp; / &nbsp; 공동 도감 예시</span>
        {process.env.NL_YEARBOOK !== '1' && (
          <a
            className="annual-start"
            href="https://nature-lens-yearbook.light-one.workers.dev/"
            rel="noreferrer"
          >
            모임 도감 시작하기 <span aria-hidden="true">↗</span>
          </a>
        )}
      </header>
      <section className="annual-cover">
        <div>
          <div className="annual-imprint">우리 동네 관찰 모임 · 벚나무 2호</div>
          <h1>
            한 주에 한 장,
            <br />
            나무 한 그루의 일 년
          </h1>
          <p>
            세 사람이 같은 나무를 관찰해요. 사진 한 장과 한 줄을 남기고, 다음 주에는 친구가 남긴 질문에서
            시작해요.
          </p>
        </div>
        <img src={base + '/yearbook-cherry.svg'} width="238" height="176" alt="" />
      </section>
      <WeekReader />
      <section className="annual-after">
        <h2>열두 달이 모이면</h2>
        <p>
          겨울눈부터 꽃과 열매까지, 한 나무가 달라지는 모습을 엮어요. 모임에 보여 줄 사진과 월간 도감, 한 해
          도감에 실을 사진은 각각 고릅니다.
        </p>
        <p>이 화면은 가상 기록으로 만든 예시예요. 실제 사진은 읽거나 공유하지 않아요.</p>
        {process.env.NL_YEARBOOK === '1' ? (
          <a href="/">
            내 관찰 기록하기 <span aria-hidden="true">→</span>
          </a>
        ) : (
          <>
            <a href={base + '/mobile/'}>
              모바일에서 내 관찰 시작하기 <span aria-hidden="true">→</span>
            </a>
            <small>저장한 사진은 모바일의 ‘저널’에서 내 관찰 달력으로 볼 수 있어요.</small>
          </>
        )}
      </section>
    </main>
  );
}
