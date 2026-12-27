import { afterEach, expect, it, vi } from 'vitest';
import { createPluginHost } from '../src/plugin/host';
import { createJellyfinHost, normalizeSources } from '../src/jellyfin/client';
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
  expect(restored.previewSettings).toEqual({...settings,startMuted:true,preloadNext:true,wholeVideos:false,aspectRatio:"auto"});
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
    expect(parsed.searchParams.get('Fields')).toBe('RunTimeTicks,DateCreated');
    return new Response(JSON.stringify({Items:[{Id:'video',Name:'Clip',RunTimeTicks:50_000_000,DateCreated:'2024-05-01T10:00:00Z'},{Id:'unknown',Name:'Unknown runtime'}],TotalRecordCount:2}));
  });
  vi.stubGlobal('fetch',fetchMock);
  const host=createJellyfinHost({server:'https://example.test',token:'test',userId:'user',deviceId:'device'},()=>{});
  const items=await host.videos('selected-folder',new AbortController().signal);
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({id:'video',name:'Clip',duration:5,dateCreated:'2024-05-01T10:00:00Z'});
});
it('walks folders non-recursively when the recursive query returns no videos',async()=>{
  const requests: URL[]=[];
  const fetchMock=vi.fn(async(url: unknown)=>{
    const parsed=new URL(String(url));
    requests.push(parsed);
    const parent=parsed.searchParams.get('ParentId');
    const start=Number(parsed.searchParams.get('StartIndex'));
    if(parsed.searchParams.get('Recursive')==='true') return new Response(JSON.stringify({Items:[],TotalRecordCount:0}));
    expect(parsed.searchParams.get('IncludeItemTypes')).toBe('Folder,Video,Movie,Episode,MusicVideo');
    expect(parsed.searchParams.get('Fields')).toBe('RunTimeTicks,DateCreated');
    expect(parsed.searchParams.get('Limit')).toBe('200');
    if(parent==='library') return new Response(JSON.stringify({Items:[{Id:'a',Name:'A',Type:'Folder'},{Id:'b',Name:'B',Type:'Folder'}],TotalRecordCount:2}));
    if(parent==='a'&&start===0) return new Response(JSON.stringify({Items:[{Id:'a-child',Name:'Child',Type:'Folder'},{Id:'v1',Name:'One',Type:'Video',RunTimeTicks:10_000_000}],TotalRecordCount:3}));
    if(parent==='a'&&start===2) return new Response(JSON.stringify({Items:[{Id:'v2',Name:'Unknown',Type:'Video'},{Id:'v3',Name:'Three',Type:'Video',RunTimeTicks:30_000_000}],TotalRecordCount:3}));
    if(parent==='b') return new Response(JSON.stringify({Items:[{Id:'v5',Name:'Five',Type:'Movie',RunTimeTicks:50_000_000}],TotalRecordCount:1}));
    if(parent==='a-child') return new Response(JSON.stringify({Items:[{Id:'v4',Name:'Four',Type:'Episode',RunTimeTicks:40_000_000}],TotalRecordCount:1}));
    throw new Error(`Unexpected request: ${parsed}`);
  });
  vi.stubGlobal('fetch',fetchMock);
  const host=createJellyfinHost({server:'https://example.test',token:'test',userId:'user',deviceId:'device'},()=>{});
  const items=await host.videos('library',new AbortController().signal);
  expect(items.map(item=>item.id)).toEqual(['v1','v3','v5','v4']);
  expect(requests.map(request=>request.searchParams.get('ParentId'))).toEqual(['library','library','a','a','b','a-child']);
  expect(requests.map(request=>request.searchParams.get('Recursive'))).toEqual(['true','false','false','false','false','false']);
  expect(requests[3].searchParams.get('StartIndex')).toBe('2');
});
it('does not walk folders when the recursive query returns videos',async()=>{
  const fetchMock=vi.fn(async(url: unknown)=>{
    const parsed=new URL(String(url));
    expect(parsed.searchParams.get('Recursive')).toBe('true');
    return new Response(JSON.stringify({Items:[{Id:'v',Name:'Clip',Type:'Video',RunTimeTicks:50_000_000}],TotalRecordCount:1}));
  });
  vi.stubGlobal('fetch',fetchMock);
  const host=createJellyfinHost({server:'https://example.test',token:'test',userId:'user',deviceId:'device'},()=>{});
  const items=await host.videos('library',new AbortController().signal);
  expect(items).toHaveLength(1);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it('stops the folder walk when the signal is aborted',async()=>{
  const controller=new AbortController();
  const requests: string[]=[];
  const fetchMock=vi.fn(async(url: unknown)=>{
    const parsed=new URL(String(url));
    const parent=parsed.searchParams.get('ParentId')!;
    requests.push(parent);
    if(parsed.searchParams.get('Recursive')==='true') return new Response(JSON.stringify({Items:[],TotalRecordCount:0}));
    if(parent==='library') return new Response(JSON.stringify({Items:[{Id:'a',Name:'A',Type:'Folder'}],TotalRecordCount:1}));
    if(parent==='a') { controller.abort(); return new Response(JSON.stringify({Items:[{Id:'v',Name:'Clip',Type:'Video',RunTimeTicks:10_000_000}],TotalRecordCount:1})); }
    throw new Error(`Unexpected request: ${parent}`);
  });
  vi.stubGlobal('fetch',fetchMock);
  const host=createJellyfinHost({server:'https://example.test',token:'test',userId:'user',deviceId:'device'},()=>{});
  await expect(host.videos('library',controller.signal)).rejects.toMatchObject({name:'AbortError'});
  expect(requests).toEqual(['library','library','a']);
});
it('avoids revisiting folders when walking cyclic folder data',async()=>{
  const requests: string[]=[];
  const fetchMock=vi.fn(async(url: unknown)=>{
    const parsed=new URL(String(url));
    const parent=parsed.searchParams.get('ParentId')!;
    requests.push(parent);
    if(parsed.searchParams.get('Recursive')==='true') return new Response(JSON.stringify({Items:[],TotalRecordCount:0}));
    if(parent==='library') return new Response(JSON.stringify({Items:[{Id:'a',Name:'A',Type:'Folder'}],TotalRecordCount:1}));
    if(parent==='a') return new Response(JSON.stringify({Items:[{Id:'b',Name:'B',Type:'Folder'},{Id:'v1',Name:'One',Type:'Video',RunTimeTicks:10_000_000}],TotalRecordCount:2}));
    if(parent==='b') return new Response(JSON.stringify({Items:[{Id:'a',Name:'A again',Type:'Folder'},{Id:'library',Name:'Root again',Type:'Folder'},{Id:'v2',Name:'Two',Type:'Video',RunTimeTicks:20_000_000}],TotalRecordCount:3}));
    throw new Error(`Unexpected request: ${parent}`);
  });
  vi.stubGlobal('fetch',fetchMock);
  const host=createJellyfinHost({server:'https://example.test',token:'test',userId:'user',deviceId:'device'},()=>{});
  const items=await host.videos('library',new AbortController().signal);
  expect(items.map(item=>item.id)).toEqual(['v1','v2']);
  expect(requests).toEqual(['library','library','a','b']);
});
it('loads and saves access configuration, sources and lists users',async()=>{
  const fetchMock=vi.fn(async(url: unknown,init?: RequestInit)=>{
    const value=String(url);
    if(value.endsWith('/Shorts/AccessConfig')&&init?.method==='POST') return new Response(JSON.stringify({allowAllUsers:false,allowedUserIds:['abc'],sources:[{userId:'u1',libraryId:'lib',folderId:'f',folderName:'Folder'}]}));
    if(value.endsWith('/Shorts/AccessConfig')) return new Response(JSON.stringify({allowAllUsers:true,allowedUserIds:[],sources:[{userId:'u1',libraryId:'lib',folderId:'',folderName:''}]}));
    if(value.endsWith('/Shorts/UserSource')&&init?.method==='POST') return new Response(JSON.stringify({source:{libraryId:'lib',folderId:'f',folderName:'Folder'}}));
    if(value.endsWith('/Shorts/Access')) return new Response(JSON.stringify({allowed:true,source:{libraryId:'lib',folderId:'f',folderName:'Folder'}}));
    if(value.endsWith('/Users')) return new Response(JSON.stringify([{Id:'u1',Name:'Alice',Policy:{IsAdministrator:false}},{Id:'u2',Name:'Admin',Policy:{IsAdministrator:true}}]));
    throw new Error(`Unexpected request: ${value}`);
  });
  vi.stubGlobal('fetch',fetchMock);
  const host=createJellyfinHost({server:'https://example.test',token:'test',userId:'admin',deviceId:'device'},()=>{});
  const signal=new AbortController().signal;
  await expect(host.accessConfig!(signal)).resolves.toEqual({allowAllUsers:true,allowedUserIds:[],sources:[{userId:'u1',libraryId:'lib',folderId:'',folderName:''}]});
  await expect(host.saveAccessConfig!({allowAllUsers:false,allowedUserIds:['abc'],sources:[{userId:'u1',libraryId:'lib',folderId:'f',folderName:'Folder'}]},signal)).resolves.toEqual({allowAllUsers:false,allowedUserIds:['abc'],sources:[{userId:'u1',libraryId:'lib',folderId:'f',folderName:'Folder'}]});
  await expect(host.users!(signal)).resolves.toEqual([{id:'u1',name:'Alice',isAdministrator:false},{id:'u2',name:'Admin',isAdministrator:true}]);
  await expect(host.userSource!(signal)).resolves.toEqual({libraryId:'lib',folderId:'f',folderName:'Folder'});
  await expect(host.saveUserSource!({libraryId:'lib',folderId:'f',folderName:'Folder'},signal)).resolves.toEqual({libraryId:'lib',folderId:'f',folderName:'Folder'});
});
it('loads, saves, updates and deletes saved playlists',async()=>{
  const fetchMock=vi.fn(async(url: unknown,init?: RequestInit)=>{
    const value=String(url);
    const method=init?.method??'GET';
    if(value.endsWith('/Shorts/Playlists')&&method==='POST') return new Response(JSON.stringify({id:'p1',name:'Faves',updatedAt:'2024-01-02T00:00:00Z',currentVideoId:'v2',videos:[{id:'v1',name:'One',duration:60,series:'Show',dateCreated:'2024-01-01T00:00:00Z'},{id:'v2',name:'Two',duration:120}]}));
    if(value.endsWith('/Shorts/Playlists')&&method==='GET') return new Response(JSON.stringify({activePlaylistId:'p1',playlists:[{id:'p1',name:'Faves',count:2,currentVideoId:'v2',updatedAt:'2024-01-02T00:00:00Z'}]}));
    if(value.endsWith('/Shorts/Playlists/p1/progress')&&method==='POST') return new Response(JSON.stringify({id:'p1',currentVideoId:'v1'}));
    if(value.endsWith('/Shorts/Playlists/active')&&method==='POST') return new Response(JSON.stringify({activePlaylistId:'p1'}));
    if(value.endsWith('/Shorts/Playlists/p1')&&method==='GET') return new Response(JSON.stringify({id:'p1',name:'Faves',updatedAt:'2024-01-02T00:00:00Z',currentVideoId:'v2',videos:[{id:'v1',name:'One',duration:60},{id:'v2',name:'Two',duration:120}]}));
    if(value.endsWith('/Shorts/Playlists/p1')&&method==='DELETE') return new Response(null,{status:204});
    throw new Error(`Unexpected request: ${method} ${value}`);
  });
  vi.stubGlobal('fetch',fetchMock);
  const host=createJellyfinHost({server:'https://example.test',token:'test',userId:'user',deviceId:'device'},()=>{});
  const signal=new AbortController().signal;
  await expect(host.playlists!(signal)).resolves.toEqual({activePlaylistId:'p1',playlists:[{id:'p1',name:'Faves',count:2,currentVideoId:'v2',updatedAt:'2024-01-02T00:00:00Z'}]});
  await expect(host.getPlaylist!('p1',signal)).resolves.toEqual({id:'p1',name:'Faves',updatedAt:'2024-01-02T00:00:00Z',currentVideoId:'v2',videos:[{id:'v1',name:'One',duration:60},{id:'v2',name:'Two',duration:120}]});
  await expect(host.savePlaylist!({name:'Faves',videos:[{id:'v1',name:'One',duration:60},{id:'v2',name:'Two',duration:120}],currentVideoId:'v2'},signal)).resolves.toEqual({id:'p1',name:'Faves',updatedAt:'2024-01-02T00:00:00Z',currentVideoId:'v2',videos:[{id:'v1',name:'One',duration:60,series:'Show',dateCreated:'2024-01-01T00:00:00Z'},{id:'v2',name:'Two',duration:120}]});
  await expect(host.savePlaylistProgress!('p1','v1',signal)).resolves.toBeUndefined();
  await expect(host.setActivePlaylist!('p1',signal)).resolves.toBe('p1');
  await expect(host.deletePlaylist!('p1',signal)).resolves.toBeUndefined();
});
it('normalizes camelCase and PascalCase access sources',()=>{
  expect(normalizeSources([{UserId:'u1',LibraryId:'lib',FolderId:'folder',FolderName:'Trips'}])).toEqual([{userId:'u1',libraryId:'lib',folderId:'folder',folderName:'Trips'}]);
  expect(normalizeSources([{userId:'u2',libraryId:'lib'}])).toEqual([{userId:'u2',libraryId:'lib',folderId:'',folderName:''}]);
  expect(normalizeSources([{UserId:'u3'},null,{userId:'u4',libraryId:'lib',FolderId:null,FolderName:null}])).toEqual([{userId:'u4',libraryId:'lib',folderId:'',folderName:''}]);
});
