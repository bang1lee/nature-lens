import {describe, expect, it} from 'vitest';
import {checkSubscription, launchBrief, parseBoard, planFor} from '../.harness2/scripts/yearbook-swarm.mjs';

const fixture = [
  'Swarm board "NL yearbook 41bde520" · 6 posts · [follow: on]',
  'Roster · 4 members, 4 waiting',
  '  coordinator  Gemini Helium (XHigh)  ○ waiting',
  '  observer  Gemini Helium (XHigh)  ○ waiting',
  '  editor  Gemini Neon (High)  ○ waiting',
  '  verifier  Gemini Carbon (High)  ○ waiting',
  'Posts · 6 total',
  '  #1  09:00 coordinator @observer first',
  '  #2  09:00 coordinator @editor second',
  '  #3  09:00 coordinator @verifier third',
  '  #4  09:01 observer @coordinator [done] synthetic nonpublic note',
  '  #5  09:01 editor @coordinator [done] example',
  '  #6  09:02 verifier @coordinator [done] cross-check',
].join('\n');

describe('annual collaborative field guide planning', () => {
  it('limits the yearbook team to a self-contained planning prompt with no files', () => {
    const p = planFor( '41bde520');
    expect(p.files).toEqual([]);
    expect(p.coordinatorModel).toBe('gemini-helium-xhigh');
    expect(p.workerModels).toEqual(['gemini-helium-xhigh','gemini-4-neon-high','gemini-4-carbon-high']);
    expect(p.command).toMatch(/^\/swarm /);
    for (const role of ['observer','editor','verifier']) expect(p.command).toContain('@'+role);
    expect(p.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(planFor('0123aaaa').fingerprint).toBe(p.fingerprint);
    const b = launchBrief(p,'2026-12-22T13:50:56.000Z');
    expect(b).toContain('2026-12-22T13:50:56.000Z');
    expect(b).not.toContain('/tmp/');
    expect(b).not.toContain('/Users/');
    expect(b).not.toContain('CODING_STANDARDS');
  });
  it('parses older dated rows together with today, without treating a stale or failed role as ready', () => {
    const older = fixture.replaceAll('09:00', 'Dec 22 09:00').replaceAll('09:01', 'Dec 22 09:01');
    const inspect = (s:string) => parseBoard(s);
    expect(inspect(older).reported).toBe(true);
    expect(inspect(older).posts[3].time).toBe('Dec 22 09:01');
    expect(inspect(older.replace('Dec 22', 'Dec 44')).reported).toBe(false);
    expect(inspect(older.replace('09:02','25:02')).reported).toBe(false);
    expect(inspect(older.replace('4 waiting','3 waiting, 1 failed')).reported).toBe(false);
    expect(inspect(older.replace('○ waiting', '✕ failed')).reported).toBe(false);
  });
  it('requires the annual roles, exact models, complete ordered reports, and no generated approval', () => {
    const inspect = (s:string) => parseBoard(s);
    const r = inspect(fixture);
    expect(r.reported).toBe(true);
    expect(JSON.stringify(r)).not.toContain('nonpublic');
    expect(r).not.toHaveProperty('approved');
    expect(parseBoard(fixture.replace('yearbook','other')).reported).toBe(false);
    for (const s of [
      fixture.replace('XHigh','High'), fixture.replace('Gemini Neon','Gemini Helium'),
      fixture.replace('Gemini Carbon','Gemini Neon'), fixture.replace('4 waiting','3 waiting'),
      fixture.replace('09:01 editor @coordinator [done]', '09:01 editor @observer [done]'),
      fixture.replace('09:01 editor @coordinator [done]', '09:01 editor @coordinator pending'),
      fixture.replace('#5  ', '#7  '), fixture.replace('09:02 verifier','09:02 editor'),
    ]) expect(inspect(s).reported).toBe(false);
  });
  const windows = [
    { id: 'gemini-weekly', remaining_fraction: 0.5 },
    { id: 'gemini-5h', remaining_fraction: 0.35 },
  ];
  it('preflights both subscription windows without accepting credits or alternate billing', () => {
    expect(checkSubscription({}, windows, {})).toEqual({ 'gemini-weekly': 50, 'gemini-5h': 35 });
    for (const config of [{ useG1Credits: 'on' }, { gcp: {} }, { customModelsConfig: {} }]) {
      expect(() => checkSubscription(config, windows, {})).toThrow();
    }
    expect(() => checkSubscription({}, windows, { GOOGLE_API_KEY: 'fixture' })).toThrow();
    for (const fraction of [0.049, NaN, 2, null, '0.25']) {
      expect(() => checkSubscription({}, [windows[0], { ...windows[1], remaining_fraction: fraction }], {})).toThrow();
    }
    expect(() => checkSubscription({}, windows.slice(0, 1), {})).toThrow();
  });
});
