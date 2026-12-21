import { identificationEndpoint, requestIdentification } from '../ai/client';
import type { IdentificationResult } from '../ai/contract';
import { getSupabase } from '../cloud/client';
import { cloudConfig } from '../cloud/config';
import { getOrCreateGuestSession } from '../cloud/guest-session';
import type { LensIdentifyResponse } from './contract';

export const mobilePlantIdentificationReady = Boolean(identificationEndpoint && cloudConfig.enabled);

export function toLensIdentification(result: IdentificationResult): LensIdentifyResponse {
  if (result.provider !== 'plantnet') throw new Error('식물 식별 응답을 확인할 수 없어요.');
  return {
    state: result.state === 'candidates' ? 'candidates' : 'uncertain',
    provider: 'plantnet',
    candidates: result.state === 'candidates' ? result.candidates : [],
    guide: null,
  };
}

/** The /mobile and /lens surfaces share the same authenticated plant gateway. */
export async function identifyWithMobilePlantService(photo: string, signal: AbortSignal): Promise<LensIdentifyResponse> {
  if (!mobilePlantIdentificationReady || !identificationEndpoint) throw new Error('실제 식별 서버가 설정되지 않았어요.');
  const { session } = await getOrCreateGuestSession(await getSupabase());
  signal.throwIfAborted();
  return toLensIdentification(await requestIdentification(identificationEndpoint, session.access_token, {
    requestId: crypto.randomUUID(),
    observationId: crypto.randomUUID(),
    photo,
    taxonGroup: 'plant',
    transmissionConsent: true,
    noPeople: true,
  }, signal));
}
