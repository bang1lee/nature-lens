'use client';

import { useEffect, useRef, useState } from 'react';
import { ambientLightAvailable, readAmbientLightOnce, type AmbientLightResult } from '@/lib/ambient-light';

type MeterState = AmbientLightResult | { status: 'checking' | 'idle' | 'reading' };

function statusText(state: MeterState): string {
  switch (state.status) {
    case 'checking': return '주변 조도 센서 지원 여부를 확인하고 있어요.';
    case 'idle': return '버튼을 누르면 기기 센서로 현재 주변 조도를 한 번 읽어요.';
    case 'reading': return '주변 조도를 읽고 있어요.';
    case 'success': return `현재 주변 조도: ${state.lux.toLocaleString('ko-KR')} lx. 이 값은 저장하지 않아요.`;
    case 'unavailable': return '이 기기 또는 브라우저에서는 주변 조도 센서를 사용할 수 없어요. 아래에서 사진 밝기를 추정할 수 있어요.';
    case 'denied': return '기기 또는 브라우저에서 센서 사용이 허용되지 않았어요. 아래에서 사진 밝기를 추정할 수 있어요.';
    case 'timeout': return '센서에서 값을 받지 못했어요. 다시 시도하거나 아래에서 사진 밝기를 추정해 주세요.';
    case 'error': return '센서 값을 읽지 못했어요. 다시 시도하거나 아래에서 사진 밝기를 추정해 주세요.';
  }
}

export default function AmbientLightMeter() {
  const [state, setState] = useState<MeterState>({ status: 'checking' });
  const cancel = useRef<() => void>(() => {});

  useEffect(() => {
    setState({ status: ambientLightAvailable() ? 'idle' : 'unavailable' });
    return () => cancel.current();
  }, []);

  function read() {
    cancel.current();
    setState({ status: 'reading' });
    cancel.current = readAmbientLightOnce(setState);
  }

  return (
    <div>
      <h3>현재 주변 조도</h3>
      <p>기기 센서의 값으로, 사진 밝기 추정과는 달라요. 기기와 브라우저에 따라 값이 다를 수 있어요.</p>
      <button
        type="button"
        disabled={state.status === 'checking' || state.status === 'reading' || state.status === 'unavailable'}
        onClick={read}
      >
        주변 조도 한 번 읽기
      </button>
      <p role="status">{statusText(state)}</p>
    </div>
  );
}
