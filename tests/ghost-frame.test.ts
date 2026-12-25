import {describe,expect,it} from 'vitest';
import {ghostOpacity,GHOST_DEFAULT_OPACITY,GHOST_MAX_SIDE,stillSize} from '../src/lib/ghost-frame';

describe('ghost overlay helpers',()=>{
 it('keeps small frames as they are and caps the long side',()=>{
  expect(stillSize(1280,720)).toEqual({width:1280,height:720});
  expect(stillSize(4032,3024)).toEqual({width:GHOST_MAX_SIDE,height:1536});
  expect(stillSize(3024,4032)).toEqual({width:1536,height:GHOST_MAX_SIDE});
 });
 it('refuses a camera that reports no size yet',()=>{
  expect(()=>stillSize(0,0)).toThrow();
 });
 it('keeps the live view visible: overlay at most 80%',()=>{
  expect(ghostOpacity(40)).toBe(0.4);
  expect(ghostOpacity(100)).toBe(0.8);
  expect(ghostOpacity(-5)).toBe(0);
  expect(ghostOpacity(Number.NaN)).toBe(GHOST_DEFAULT_OPACITY);
 });
});
