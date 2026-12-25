import {describe,expect,it} from 'vitest';
import {nextIndex,reactionTotal,screenQueue} from '../src/lib/lens/camp-screen';

const card=(id:string,o:Partial<{pinned:boolean;hidden:boolean;createdAt:string}>={})=>({
 id,classCode:'NL-KIDS-01',authorOwnerId:'o',authorName:'가상',teamName:'1모둠',missionId:'m',speciesKorean:'민들레',scientificName:'Taraxacum',
 photoUrl:'data:image/jpeg;base64,AAAA',note:'',oneWord:'',reactions:{sprout:1,eye:2,sparkle:0,heart:3},myReactions:[],pinned:false,hidden:false,
 comments:[],storageMode:'browser-demo' as const,createdAt:'2026-12-20T00:00:00.000Z',updatedAt:'2026-12-20T00:00:00.000Z',...o});

describe('camp big screen',()=>{
 it('never shows hidden cards, puts pinned first, then newest',()=>{
  const q=screenQueue([card('old'),card('hid',{hidden:true}),card('new',{createdAt:'2026-12-25T00:00:00.000Z'}),card('pin',{pinned:true})]);
  expect(q.map(c=>c.id)).toEqual(['pin','new','old']);
 });
 it('adds up all cheers',()=>{expect(reactionTotal(card('a'))).toBe(6);});
 it('keeps the current card after a refresh and wraps around',()=>{
  const q=[{id:'a'},{id:'b'},{id:'c'}];
  expect(nextIndex(q,'b',0)).toBe(1);
  expect(nextIndex(q,'c',1)).toBe(0);
  expect(nextIndex(q,'a',-1)).toBe(2);
  expect(nextIndex(q,'gone',0)).toBe(0);
  expect(nextIndex([],null,1)).toBe(0);
 });
});
