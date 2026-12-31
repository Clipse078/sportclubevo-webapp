// Exercise real React components with local DOM host doubles. No device or network.
const path=require('path'),fs=require('fs'),assert=require('node:assert/strict');
const deps=path.resolve(process.argv[2],'node_modules');
const lib=name=>require(path.join(deps,name));
const React=lib('react'),ts=lib('typescript'),{JSDOM}=lib('jsdom');
const dom=new JSDOM('<main></main>',{url:'https://example.invalid'});
global.window=dom.window;global.document=window.document;global.IS_REACT_ACT_ENVIRONMENT=true;
const {act}=React,root=lib('react-dom/client').createRoot(document.querySelector('main'));
const tag=name=>({children,onPress,disabled,accessibilityRole,accessibilityState,accessibilityLabel,value,onChangeText})=>React.createElement(name,{role:accessibilityRole,'aria-selected':accessibilityState?.selected,'aria-disabled':accessibilityState?.disabled,'aria-label':accessibilityLabel,onClick:onPress,disabled,value,onChange:onChangeText?e=>onChangeText(e.target.value):undefined},children);
const View=tag('div'),Text=tag('span'),none=()=>null;
let state,back,dialog,privacyReads=0,writes=0,load,mode='light',expectedScope;
const failure=()=>Promise.reject(Object.assign(Error(),{code:401}));
const event={title:'Junioren',location:'Halle 4',label:'Kind A · F2',id:'reply:TRAINING:a:p',actions:['YES','NO'],state:'OPEN',startAt:'2027-01-04T10:00:00Z',endAt:'2027-01-04T11:00:00Z'};
const staff={...event,id:'coach:TRAINING:c',label:'U16 · Trainerteam',title:'Trainerturnier',state:undefined,actions:['REQUEST']};
const fixture=name=>({events:[event,staff],inbox:[event,staff],count:2,theme:{bg:'#000000',fg:'#ffffff'},user:{first:'Test',club:{name,id:name},membership:name}});
load=failure;
const api={load:(_,scope)=>{expectedScope=scope;return load(scope)},login:async()=>fixture('Club A'),logout:async()=>{},privacy:async user=>{privacyReads++;return {controller:user.club.name+' Office',privacyNotice:'Approved wording',authorityNotice:'Guardian',withdrawal:'Contact',approvedAt:new Date().toISOString()}},act:async()=>{writes++}};
const native={View,Text,TextInput:tag('input'),ScrollView:View,Pressable:tag('button'),Modal:View,Image:none,RefreshControl:none,StatusBar:none,ActivityIndicator:none,KeyboardAvoidingView:View,Platform:{OS:'ios'},useColorScheme:()=>mode,AppState:{currentState:'active',addEventListener:(_,fn)=>{state=fn;return {remove(){}}}},BackHandler:{addEventListener:(_,fn)=>{back=fn;return {remove(){}}}},Alert:{alert:(title,body,buttons)=>dialog={title,body,buttons}}};
function compile(file){
 const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file+'x',compilerOptions:{jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 const out={};new Function('exports','require',js)(out,key=>{
 if(key==='react')return React;if(key==='react-native')return native;if(key==='react-native-safe-area-context')return {SafeAreaProvider:View,SafeAreaView:View};
 if(key==='./calendar')return require('../calendar');if(key==='./Privacy')return compile('Privacy.js');if(key==='./client')return {...require('../client'),client:()=>api};if(key==='./conflicts')return require('../conflicts');
 if(key==='@expo/vector-icons/Ionicons')return none;throw Error(key)
 });return out;
}
const text=()=>document.body.textContent;
async function click(name){
 const button=[...document.querySelectorAll('button')].find(x=>x.textContent===name||x.getAttribute('aria-label')===name);
 assert.ok(button&&!button.disabled,'Missing '+name+' in '+text());await act(async()=>button.click());
}
async function type(index,value){
 const el=document.querySelectorAll('input')[index];await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new window.Event('input',{bubbles:true}))})
}
(async()=>{
 const App=compile('App.js').default;
 await act(async()=>root.render(React.createElement(App)));assert.match(text(),/Willkommen/);
 assert.ok(document.querySelector('[role="button"][aria-disabled="true"]'));
 await click('Datenschutzerklärung');assert.equal(privacyReads,0);await click('Fertig');
 await type(0,'demo@example.invalid');await type(1,'fake');await click('Anmelden');assert.match(text(),/Club A/);
 assert.ok(document.querySelector('[aria-label="Alle Aktionen"]'));
 assert.ok(document.querySelector('[aria-label="Alle Termine"]'));
 const task={id:'task:t',version:'v1',label:'Material',title:'Bälle',actions:['COMMENT','DONE']};
 const tasks=(id='one',item=task)=>({...fixture('Club A'),user:{...fixture('Club A').user,id},inbox:[item,event,staff]});
 const resume=async()=>{await act(async()=>state('background'));await act(async()=>state('active'))};
 const openTask=async()=>{await click('Aktionen');await act(async()=>[...document.querySelectorAll('button')].find(x=>x.textContent.includes('Bälle')).click())};
 const value=()=>document.querySelector('input').value;
 load=async()=>tasks();await resume();await openTask();await type(0,'Drei fehlen');await act(async()=>{back()});
 await openTask();assert.equal(value(),'Drei fehlen');load=async()=>{throw Object.assign(Error(),{code:503})};await resume();assert.equal(document.querySelectorAll('input').length,0);
 load=async()=>tasks();await click('Erneut verbinden');await openTask();assert.equal(value(),'Drei fehlen');assert.equal(writes,0);
 await click('Erledigt');assert.match(dialog.body,/verworfen/);
 await resume();await openTask();assert.equal(value(),'Drei fehlen');await click('Entwurf verwerfen');assert.equal(value(),'');
 await type(0,'private');load=async()=>tasks('two');await resume();await openTask();assert.equal(value(),'');
 await type(0,'version');load=async()=>tasks('two',{...task,version:'v2'});await resume();await openTask();assert.equal(value(),'');assert.equal(writes,0);
 await act(async()=>{back()});
 await click('Kalender');await click('Trainerteam');
 assert.equal(document.querySelector('[role="tab"][aria-selected="true"]').textContent,'Kalender');
 assert.equal(document.querySelector('[role="button"][aria-selected="true"]').textContent,'Trainerteam');
 assert.ok(document.querySelector('[role="header"]').textContent.includes('Meine Termine'));
 assert.match(text(),/Trainerturnier/);assert.doesNotMatch(text(),/Junioren/);
 await click('Kind A');assert.ok(document.querySelector('[aria-label*="Kind A"][aria-label*="Halle 4"]'));assert.doesNotMatch(text(),/Trainerturnier/);await click('Alle');await type(0,'other');assert.doesNotMatch(text(),/Junioren/);await type(0,'F2');assert.match(text(),/Junioren/);await type(0,'Halle 4');assert.match(text(),/Junioren/);
 await click('Aktionen');await act(async()=>[...document.querySelectorAll('button')].find(x=>x.textContent.includes('Junioren')).click());
 assert.match(text(),/Halle 4/);await click('Zusagen');assert.match(dialog.body,/Kind A/);assert.match(dialog.body,/Halle 4/);assert.equal(writes,0);await act(async()=>{back()});
 mode='dark';await click('Profil');await click('Datenschutzerklärung');assert.match(text(),/Club A Office/);assert.equal(privacyReads,1);
 await act(async()=>state('background'));assert.doesNotMatch(text(),/Club A|Approved wording/);
 load=async()=>({...fixture('Club B'),events:[],inbox:[],count:0});
 await act(async()=>state('active'));assert.match(text(),/Club B/);await act(async()=>{dialog.buttons[1].onPress()});assert.equal(writes,0);assert.doesNotMatch(text(),/Club A|Approved wording|Kind A/);
 await click('Profil');await click('Datenschutzerklärung');assert.match(text(),/Club B Office/);assert.equal(privacyReads,2);
 await click('Fertig');
 let finishPrivacy;const savedPrivacy=api.privacy;
 api.privacy=()=>new Promise(resolve=>{finishPrivacy=resolve});
 await click('Datenschutzerklärung');assert.match(text(),/Vereinshinweise werden geladen/);
 await click('Fertig');
 api.privacy=async()=>({controller:'New approved office',privacyNotice:'New approved wording',authorityNotice:'Guardian',withdrawal:'Contact',approvedAt:new Date().toISOString()});
 await click('Datenschutzerklärung');assert.match(text(),/New approved wording/);
 await act(async()=>finishPrivacy({controller:'Old office',privacyNotice:'Old private wording',authorityNotice:'Guardian',withdrawal:'Contact',approvedAt:new Date().toISOString()}));
 assert.doesNotMatch(text(),/Old private wording/);assert.match(text(),/New approved wording/);
 api.privacy=savedPrivacy;
 await act(async()=>state('background'));load=async()=>{throw Object.assign(Error(),{code:503})};
 await act(async()=>state('active'));assert.match(text(),/Verbindung unterbrochen/);
 assert.doesNotMatch(text(),/Club B|Approved wording/);assert.equal(document.querySelectorAll('input').length,0);
 load=async()=>fixture('Club B');await click('Erneut verbinden');assert.match(text(),/Club B/);assert.equal(writes,0);
 await act(async()=>state('background'));load=failure;await act(async()=>state('active'));assert.doesNotMatch(text(),/Club B|Approved wording/);assert.match(text(),/Willkommen/);
 const sibling={...event,id:'reply:TRAINING:a:q',label:'Kind B · F2',state:'YES'};
 const family={...fixture('Family'),events:[event,sibling,{...event,id:'reply:MATCH:a:r',label:'Kind C · F2'},{...event,id:'reply:TRAINING:a:s',ambiguous:true,label:'Unklar',actions:[]}]};
 api.login=async()=>family;load=async()=>family;
 let sent;api.act=async(_,card,key)=>{sent=[card.id,key];writes++};
 await type(0,'demo@example.invalid');await type(1,'fake');await click('Anmelden');
 await click('Kalender');await act(async()=>document.querySelector('[aria-label*="Kind A"][aria-label*="Halle 4"]').click());
 assert.match(text(),/Ebenfalls eingeladen/);assert.doesNotMatch(text().split('Ebenfalls eingeladen')[1],/Unklar|Kind C/);
 await click('Zusagen');const stale=dialog;await click('Kind B · F2Zugesagt');
 await act(async()=>stale.buttons[1].onPress());assert.equal(writes,0);
 await click('Absagen');assert.match(dialog.body,/Kind B/);assert.doesNotMatch(dialog.body,/Kind A/);
 await act(async()=>dialog.buttons[1].onPress());assert.deepEqual(sent,[sibling.id,'NO']);assert.equal(writes,1);
 await act(async()=>root.unmount());
 // A cold start while inactive must not render the protected response.
 native.AppState.currentState='inactive';
 load=async()=>fixture('Initially Inactive');
 const inactive=lib('react-dom/client').createRoot(document.querySelector('main'));
 await act(async()=>inactive.render(React.createElement(App)));
 assert.doesNotMatch(text(),/Initially Inactive|Kind A/);
 load=failure;
 await act(async()=>state('active'));
 assert.doesNotMatch(text(),/Initially Inactive|Kind A/);
 assert.match(text(),/Willkommen/);
 await act(async()=>inactive.unmount());
 native.AppState.currentState='active';
 // A delayed pre-background result must not be displayed after revocation.
 let finish;load=()=>new Promise(resolve=>{finish=resolve});
 const second=lib('react-dom/client').createRoot(document.querySelector('main'));
 await act(async()=>second.render(React.createElement(App)));
 await act(async()=>state('background'));await act(async()=>state('active'));
 load=failure;await act(async()=>finish(fixture('Expired Team')));
 assert.doesNotMatch(text(),/Expired Team|Kind A/);assert.match(text(),/Willkommen/);
 await act(async()=>second.unmount());
 const connected=lib('react-dom/client').createRoot(document.querySelector('main'));
 const readOnlyTask={id:'task:readonly',title:'Eigene Aufgabe',label:'Meine Aufgabe',version:'v',state:'OPEN',actions:[]};
 const connectedFixture={...fixture('Connected Club'),user:{id:'own',first:'Test',membership:'own-membership',club:{id:'own-club',key:'own',name:'Connected Club'}},events:[{...event,id:'reply:TRAINING:a:self',label:'Ich · Team',actions:[]}],inbox:[],count:0,capabilities:{guardianSchedule:false,commands:false,readOnlyTasks:true},readOnlyTasks:[readOnlyTask]};
 load=async()=>connectedFixture;
 await act(async()=>connected.render(React.createElement(App)));assert.match(text(),/Eigene Aufgabe/);
 await click('Aktionen');assert.match(text(),/Nur zur Ansicht/);assert.match(text(),/Eigene Aufgabe/);
 await click('Profil');await click('Datenschutzerklärung');await click('Fertig');
 await act(async()=>state('background'));
 load=async scope=>{assert.equal(scope.id,'own');assert.equal(scope.membership,'own-membership');throw Object.assign(Error(),{code:409})};
 await act(async()=>state('active'));assert.equal(expectedScope.id,'own');assert.doesNotMatch(text(),/Connected Club|Eigene Aufgabe/);assert.match(text(),/Vereinszugang hat sich geändert/);
 await act(async()=>connected.unmount());dom.window.close();console.log('React screen flows passed')
})().catch(e=>{console.error(e);process.exitCode=1})
