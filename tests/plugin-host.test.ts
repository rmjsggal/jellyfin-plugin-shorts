import { afterEach, expect, it, vi } from 'vitest';
import { createPluginHost } from '../src/plugin/host';
import { createJellyfinHost } from '../src/jellyfin/client';
const api={getUrl:(path: string)=> { if (!path) throw new Error('Url name cannot be empty'); return 'https://example.test/jellyfin/'; },getCurrentUserId:()=> 'viewer',accessToken:()=> 'runtime-only-test-token',deviceId:()=> 'browser-device'};
afterEach(()=>vi.unstubAllGlobals());
it('uses the existing session and server base path without logging out the host',async()=>{
  const navigate=vi.fn();
  const fetchMock=vi.fn(async(url: unknown)=>new Response(JSON.stringify(String(url).endsWith('/Users/viewer')?{Policy:{IsAdministrator:false}}:{Items:[{Id:'movies',Name:'Movies'}]})));
  vi.stubGlobal('fetch',fetchMock);
  const host=createPluginHost(api,navigate);
  expect(await host.libraries(new AbortController().signal)).toEqual([{id:'movies',name:'Movies'}]);
  expect(fetchMock.mock.calls.map(call=>call[0])).toEqual(['https://example.test/jellyfin/Users/viewer','https://example.test/jellyfin/Users/viewer/Views']);
  expect(host.exitLabel).toBe('Back to Jellyfin');
  host.exit(); expect(navigate).toHaveBeenLastCalledWith('#/home');
  host.openVideo({id:'item',name:'Item',duration:8});expect(navigate).toHaveBeenLastCalledWith('#/details?id=item');
});
it('stores only preferences and the selected library or folder, scoped to server and viewer',()=>{
  const values=new Map<string,string>();
  const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);}};
  const host=createPluginHost(api,()=>{},storage);
  const settings={quality:'saver' as const,maxDurations:[10,20,30,40,60] as [number,number,number,number,number],excerptDurations:[2,3,5,10,15] as [number,number,number,number,number]};
  host.savePreviewSettings?.(settings,{libraryId:'home',folderId:'trips',folderName:'Trips'});
  expect([...values.values()][0]).not.toContain(api.accessToken());
  const restored=createPluginHost(api,()=>{},storage);
  expect(restored.previewSettings).toEqual({...settings,startMuted:true,preloadNext:true,aspectRatio:"auto"});
  expect(restored.libraryId).toBe('home');
  expect(restored.folderId).toBe('trips');
  expect(restored.folderName).toBe('Trips');
  expect(createPluginHost({...api,getCurrentUserId:()=> 'another-viewer'},()=>{},storage).previewSettings?.excerptDurations).toEqual([5,5,5,5,5]);
});
it('requires an existing login',()=>{
  expect(()=>createPluginHost({...api,accessToken:()=>''},()=>{})).toThrow('Sign in');
});
it('lists all server libraries for administrators using VirtualFolders item ids',async()=>{
  const fetchMock=vi.fn(async(url: unknown)=>{
    const value=String(url);
    if(value.endsWith('/Users/admin')) return new Response(JSON.stringify({Policy:{IsAdministrator:true}}));
    if(value.endsWith('/Library/VirtualFolders')) return new Response(JSON.stringify([
      {Name:'Movies',ItemId:'all-movies',CollectionType:'movies',Locations:['/media/movies']},
      {Name:'Home Videos',ItemId:'all-home',CollectionType:'homevideos',Locations:['/media']},
    ]));
    throw new Error(`Unexpected request: ${value}`);
  });
  vi.stubGlobal('fetch',fetchMock);
  const host=createJellyfinHost({server:'https://example.test',token:'test',userId:'admin',deviceId:'device'},()=>{});
  expect(await host.libraries(new AbortController().signal)).toEqual([
    {id:'all-movies',name:'Movies'},
    {id:'all-home',name:'Home Videos'},
  ]);
  expect(fetchMock.mock.calls.map(call=>call[0])).toEqual([
    'https://example.test/Users/admin',
    'https://example.test/Library/VirtualFolders',
  ]);
});
it('keeps restricted non-admin users on the Views endpoint',async()=>{
  const fetchMock=vi.fn(async(url: unknown)=>new Response(JSON.stringify(String(url).endsWith('/Users/limited')?{Policy:{IsAdministrator:false,EnableAllFolders:false,EnabledFolders:['one']}}:{Items:[{Id:'one',Name:'Allowed library'}]})));
  vi.stubGlobal('fetch',fetchMock);
  const host=createJellyfinHost({server:'https://example.test',token:'test',userId:'limited',deviceId:'device'},()=>{});
  expect(await host.libraries(new AbortController().signal)).toEqual([{id:'one',name:'Allowed library'}]);
  expect(fetchMock.mock.calls.map(call=>call[0])).toEqual(['https://example.test/Users/limited','https://example.test/Users/limited/Views']);
});
it('falls back to user views when the administrator library lookup fails',async()=>{
  const fetchMock=vi.fn(async(url: unknown)=>{
    const value=String(url);
    if(value.endsWith('/Users/admin')) return new Response(JSON.stringify({Policy:{IsAdministrator:true}}));
    if(value.endsWith('/Library/VirtualFolders')) return new Response(null,{status:500});
    if(value.endsWith('/Users/admin/Views')) return new Response(JSON.stringify({Items:[{Id:'visible',Name:'Visible library'}]}));
    throw new Error(`Unexpected request: ${value}`);
  });
  vi.stubGlobal('fetch',fetchMock);
  const host=createJellyfinHost({server:'https://example.test',token:'test',userId:'admin',deviceId:'device'},()=>{});
  expect(await host.libraries(new AbortController().signal)).toEqual([{id:'visible',name:'Visible library'}]);
});
it('browses folders with paging and search under the chosen parent',async()=>{
  const fetchMock=vi.fn(async(url: unknown)=>{
    const parsed=new URL(String(url));
    expect(parsed.pathname).toBe('/Items');
    expect(parsed.searchParams.get('UserId')).toBe('user');
    expect(parsed.searchParams.get('ParentId')).toBe('home-library');
    expect(parsed.searchParams.get('IncludeItemTypes')).toBe('Folder');
    expect(parsed.searchParams.get('Recursive')).toBe('false');
    expect(parsed.searchParams.get('StartIndex')).toBe('50');
    expect(parsed.searchParams.get('Limit')).toBe('50');
    expect(parsed.searchParams.get('SearchTerm')).toBe('trips');
    return new Response(JSON.stringify({Items:[{Id:'folder-child',Name:'Trips 2024',Type:'Folder'}],TotalRecordCount:51}));
  });
  vi.stubGlobal('fetch',fetchMock);
  const host=createJellyfinHost({server:'https://example.test',token:'test',userId:'user',deviceId:'device'},()=>{});
  await expect(host.folders('home-library',{startIndex:50,limit:50,search:' trips '},new AbortController().signal)).resolves.toEqual({items:[{id:'folder-child',name:'Trips 2024'}],total:51});
});
it('queries videos recursively from a selected folder with runtime fields',async()=>{
  const fetchMock=vi.fn(async(url: unknown)=>{
    const parsed=new URL(String(url));
    expect(parsed.pathname).toBe('/Items');
    expect(parsed.searchParams.get('ParentId')).toBe('selected-folder');
    expect(parsed.searchParams.get('Recursive')).toBe('true');
    expect(parsed.searchParams.get('IncludeItemTypes')).toBe('Movie,Episode,Video,MusicVideo');
    expect(parsed.searchParams.get('Fields')).toBe('RunTimeTicks');
    return new Response(JSON.stringify({Items:[{Id:'video',Name:'Clip',RunTimeTicks:50_000_000},{Id:'unknown',Name:'Unknown runtime'}],TotalRecordCount:2}));
  });
  vi.stubGlobal('fetch',fetchMock);
  const host=createJellyfinHost({server:'https://example.test',token:'test',userId:'user',deviceId:'device'},()=>{});
  const items=await host.videos('selected-folder',new AbortController().signal);
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({id:'video',name:'Clip',duration:5});
});
