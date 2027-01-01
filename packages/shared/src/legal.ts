export const LEGAL_VERSIONS = {
  terms: 'v1.1',
  privacy: 'v1.1',
  guidelines: 'v1.1',
};

export const LEGAL_CONFIG = {
  chatNotices: {
    startBanner: 'Identity is hidden from other users, but logged for safety. Be respectful.',
    reportReminder: 'This chat can be reported. Any rule violations may result in sanctions.',
    selfHarmSupport:
      'If you or someone you know is struggling, help is available. Contact the local suicide prevention hotline or seek medical assistance immediately.',
  },
  anonymityCopy: {
    disclaimer:
      'Your identity is strictly hidden from other students in the app. However, the platform stores an encrypted reference to your verified college email to enforce safety, prevent ban evasion, and comply with legal requests (e.g., severe threats or criminal activity).',
  },
};

export function hasCurrentConsent(rows: { document: string; version: string }[]) {
  return Object.entries(LEGAL_VERSIONS).every(([doc, v]) =>
    rows.some((row) => row.document === doc && row.version === v),
  );
}
