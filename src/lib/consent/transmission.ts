/**
 * Consent that the person gave for one photo before it leaves the device.
 *
 * Callers pass what the person actually chose in the UI. Nothing in this module
 * defaults to true: a missing or false value means the photo is not sent.
 * See docs/agents/rubrics.json `consent-before-transmit@1`.
 */
export type PhotoTransmissionConsent = {
  /** The person agreed to send this photo to the identification server. */
  transmission: boolean;
  /** The person confirmed the photo shows no people or personal details. */
  noPeople: boolean;
};

export class TransmissionConsentRequiredError extends Error {
  constructor() {
    super('사진을 보내려면 먼저 전송 동의와 사람 없음 확인을 눌러 주세요.');
    this.name = 'TransmissionConsentRequiredError';
  }
}

/** True only when the person turned on both choices for this photo. */
export function hasPhotoTransmissionConsent(consent?: Partial<PhotoTransmissionConsent> | null): consent is PhotoTransmissionConsent {
  return consent?.transmission === true && consent?.noPeople === true;
}

/** Throw before any network work unless the person gave both choices. */
export function assertPhotoTransmissionConsent(consent?: Partial<PhotoTransmissionConsent> | null): asserts consent is PhotoTransmissionConsent {
  if (!hasPhotoTransmissionConsent(consent)) throw new TransmissionConsentRequiredError();
}
