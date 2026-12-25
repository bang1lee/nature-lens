// Lens and the yearbook share one store: /api/book on the Lens Worker.
import {describe,expect,it} from 'vitest';
import {probeYearbookGroups} from '../src/components/lens/LensYearbook';

const fakeStore={idFromName:()=>'id',get:()=>({fetch:async()=>new Response(JSON.stringify({groups:[]}),{headers:{'content-type':'application/json'}})})};

// Imported by a computed path so the app's tsconfig does not pull in Worker-only types.
const workerPath='../worker/index';
const load=async()=>(await import(/* @vite-ignore */ workerPath)) as {default:{fetch:(r:Request,e:unknown)=>Promise<Response>};isYearbookPath:(p:string)=>boolean};

describe('shared yearbook server',()=>{
 it('recognises only yearbook paths',async()=>{
  const {isYearbookPath}=await load();
  expect(isYearbookPath('/api/book')).toBe(true);
  expect(isYearbookPath('/api/book/health')).toBe(true);
  expect(isYearbookPath('/api/bookmarks')).toBe(false);
  expect(isYearbookPath('/api/transfers')).toBe(false);
 });
 it('answers the yearbook health check when the store is bound',async()=>{
  const worker=(await load()).default;
  const res=await worker.fetch(new Request('https://lens.example/api/book/health'),{ALMANAC:fakeStore} as never);
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ok:true});
 });
 it('keeps the yearbook API closed without the binding',async()=>{
  const worker=(await load()).default;
  const res=await worker.fetch(new Request('https://lens.example/api/book/health'),{} as never);
  expect(res.status).toBe(404);
 });
 it('refuses a yearbook write from another site (the yearbook checks still apply)',async()=>{
  const worker=(await load()).default;
  const res=await worker.fetch(new Request('https://lens.example/api/book',{method:'POST',headers:{Origin:'https://evil.example','Content-Type':'application/json','X-Yearbook':'1'},body:'{}'}),{ALMANAC:fakeStore} as never);
  expect(res.status).toBe(403);
 });
});

describe('group probe in Lens',()=>{
 it('turns groups on only for a healthy yearbook API',async()=>{
  expect(await probeYearbookGroups((async()=>new Response(JSON.stringify({ok:true})))as never)).toBe(true);
  expect(await probeYearbookGroups((async()=>new Response('nope',{status:404}))as never)).toBe(false);
  expect(await probeYearbookGroups((async()=>{throw new Error('offline');})as never)).toBe(false);
  expect(await probeYearbookGroups((async()=>new Response('<html>'))as never)).toBe(false);
 });
});
