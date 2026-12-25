import { throwIfRequestAborted, withAbortDeadline } from '../ai/abort-deadline';
import { identificationEndpoint, requestIdentification } from '../ai/client';
import { assertPhotoTransmissionConsent, type PhotoTransmissionConsent } from '../consent/transmission';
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

/** Wait locally without cancelling Supabase's shared auth work or sending the photo later. */
function waitForAuth<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const cancel = () => reject(signal.reason ?? new DOMException('Request cancelled', 'AbortError'));
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    work.then(resolve, reject).then(() => signal.removeEventListener('abort', cancel));
  });
}

/**
 * The /mobile and /lens surfaces share the same authenticated plant gateway.
 * `consent` is what the person chose for this photo; without both choices
 * nothing is sent and no guest session is created.
 */
export async function identifyWithMobilePlantService(photo: string, signal: AbortSignal, consent: PhotoTransmissionConsent): Promise<LensIdentifyResponse> {
  assertPhotoTransmissionConsent(consent);
  if (!mobilePlantIdentificationReady || !identificationEndpoint) throw new Error('실제 식별 서버가 설정되지 않았어요.');
  throwIfRequestAborted(signal);
  const auth = withAbortDeadline(signal, 12_000);
  const { session } = await (async () => {
    try {
      const result = await waitForAuth(getSupabase().then((client) => {
        throwIfRequestAborted(auth.signal);
        return getOrCreateGuestSession(client);
      }), auth.signal);
      throwIfRequestAborted(auth.signal);
      return result;
    } finally {
      auth.dispose();
    }
  })();
  return toLensIdentification(await requestIdentification(identificationEndpoint, session.access_token, {
    requestId: crypto.randomUUID(),
    observationId: crypto.randomUUID(),
    photo,
    taxonGroup: 'plant',
    transmissionConsent: consent.transmission,
    noPeople: consent.noPeople,
  }, signal));
}
