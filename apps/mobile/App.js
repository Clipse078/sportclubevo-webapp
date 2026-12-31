import Privacy from './Privacy';
import {Alert} from 'react-native';
import React,{useEffect,useEffectEvent,useMemo,useRef,useState} from 'react';
import {View,Text,Pressable,ScrollView,RefreshControl,ActivityIndicator,TextInput,Image,AppState,KeyboardAvoidingView,Platform,StatusBar,useColorScheme,BackHandler} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
const actions={YES:'Zusagen',NO:'Absagen',MAYBE:'Vielleicht',DONE:'Erledigt',COMMENT:'Kommentar speichern',APPROVED:'Bewilligen',REJECTED:'Ablehnen',WITHDRAWN:'Zurückziehen',REQUEST:'Rückmeldung anfordern'};
const states={YES:'Zugesagt',NO:'Abgesagt',MAYBE:'Vielleicht',OPEN:'Offen'};
const {calendar,choices,visible}=require('./calendar');
const api=require('./client').client();
const pages=['Start','Kalender','Aktionen','Profil'];
const symbols=['home-outline','calendar-outline','checkbox-outline','person-outline'];

export default function App(){return <SafeAreaProvider><Screen/></SafeAreaProvider>}
function Screen(){
 const [data,setData]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState(''),[page,setPage]=useState(0);
 const [detail,setDetail]=useState(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[query,setQuery]=useState('');
 const [hidden,setHidden]=useState(AppState.currentState!=='active'),[badLogo,setBadLogo]=useState(false),[locked,setLocked]=useState(false);
 const [note,setNote]=useState(''),[message,setMessage]=useState('');
 const [filter,setFilter]=useState('');
 const [recover,setRecover]=useState(false);
 const clock=useMemo(()=>calendar(data?.timezone),[data?.timezone]);
 const {date,when}=clock;
 // Keep unsent task notes only in this mounted app and revalidate after each load.
 const drafts=useRef(new Map());
 function draftKey(user,item){
  if(!user?.id||!user.club?.id||!user.membership||!item?.version||!item.id.startsWith('task:')||!item.actions.includes('COMMENT'))return null;
  return JSON.stringify([user.id,user.club.id,user.membership,item.id,item.version]);
 }
 function editNote(value){
  const key=draftKey(data.user,detail.item);
  if(!key||background.current||pending.current)return;
  if(value.trim())drafts.current.set(key,value);else drafts.current.delete(key);
  setNote(value);
 }
 const epoch=useRef(0),currentScope=useRef(null);
 const pending=useRef(false),signed=useRef(false),resumeQueued=useRef(false),background=useRef(AppState.currentState!=='active');
 const dark=useColorScheme()==='dark',paper=dark?'#101723':'#ffffff',ink=dark?'#f3f6fb':'#111a28',sub=dark?'#bac6da':'#566073',soft=dark?'#202c3b':'#f1f4f8';
 const theme=data?.theme||{bg:'#183d72',fg:'white'};
 const club=data?.user.club;
 function navigate(n){epoch.current++;setFilter('');setPage(n);setDetail(null);setQuery('');setNote('');setMessage('')}
 async function run(mode,operation){
  if(pending.current)return;
  const initiatingScope=operation?.[0]??(mode==='in'||mode==='out'?undefined:currentScope.current??undefined);
  epoch.current++;pending.current=true;setBusy(true);setError('');setRecover(false);setPassword('');setDetail(null);setNote('');setMessage('');if(mode==='resume'||mode==='action'||mode==='refresh')setData(null);
  if(mode==='out'||mode==='in'){drafts.current.clear();currentScope.current=null;}
  if(mode==='out'){signed.current=false;setData(null);setLocked(true);setEmail('')}
  try{
   if(mode==='out'){await api.logout();setLocked(false);return}
   let failed=false;
   if(operation){try{await api.act(...operation);drafts.current.delete(draftKey(operation[0],operation[1]))}catch{failed=true}}
   const next=mode==='in'?await api.login(email,password):await api.load(undefined,initiatingScope);
   const allowed=new Set(next.inbox.map(item=>draftKey(next.user,item)));
   for(const key of drafts.current.keys())if(!allowed.has(key))drafts.current.delete(key);
   setEmail('');setBadLogo(false);setData(next);currentScope.current=next.user;signed.current=true;setLocked(false);
   setFilter('');if(mode!=='refresh'||data?.user.membership!==next.user.membership)navigate(0);
   if(operation)setMessage(failed?'Keine Bestätigung. Aktuellen Stand prüfen.':'Gespeichert');
  }catch(e){
   if([401,403,409,426].includes(e.code)){drafts.current.clear();currentScope.current=null;}
   signed.current=false;setData(null);navigate(0);
   if(mode==='out'){setError('Abmeldung noch nicht bestätigt. Verbindung prüfen und erneut versuchen.');return}
   if(mode==='boot'&&e.code===401)return;
   if(mode!=='in'&&![401,403,409].includes(e.code))setRecover(true);
   setError(e.code===426?'Diese Version ist nicht mehr kompatibel. Bitte aktualisiere die App.':operation?'Status unklar. Bitte vor einer weiteren Antwort den aktuellen Stand prüfen.':e.code===404?'Der mobile Zugang ist auf STAGE noch nicht eingerichtet.':e.code===401?'Bitte erneut anmelden.':e.code===403?'Keine aktive Vereinsmitgliedschaft.':e.code===409?'Vereinszugang hat sich geändert. Bitte erneut anmelden.':'STAGE ist nicht erreichbar. Bitte Verbindung prüfen.');
  }finally{
   pending.current=false;
   if(resumeQueued.current&&!background.current){
    resumeQueued.current=false;
    if(signed.current){setData(null);await run('resume');return}
    setHidden(false);
   }
   if(mode==='resume'&&!background.current)setHidden(false);
   setBusy(false);
  }
 }
 const runLifecycle=useEffectEvent(mode=>run(mode));
 useEffect(()=>{runLifecycle('boot');const l=AppState.addEventListener('change',state=>{
  background.current=state!=='active';
  if(background.current){epoch.current++;setHidden(true);setEmail('');setNote('');setQuery('');setPassword('');return}
  if(pending.current){resumeQueued.current=true;return}
  resumeQueued.current=false;
  if(signed.current)runLifecycle('resume');else setHidden(false);
 });return ()=>l.remove()},[]);
 useEffect(()=>{const l=BackHandler.addEventListener('hardwareBackPress',()=>{if(detail){epoch.current++;setNote('');setDetail(null);return true}if(page){navigate(0);return true}return false});return ()=>l.remove()},[detail,page]);
 const conflicts=item=>require('./conflicts').conflicts(item,data?.events||[]);
 const privacy=<Privacy api={api} user={data?.user} club={club?.name} ink={ink} sub={sub} paper={paper} soft={soft}/>;
 function confirm(item,key){
  const issued=epoch.current;
  const summary=[item.label,item.title,item.startAt&&date(item),item.location,clock.timeZone,item.id.startsWith('move:')&&'Neu · '+date({startAt:item.due,endAt:item.proposedEnd}),key==='REQUEST'&&'Frist 24 Stunden vor Beginn',key==='DONE'&&note.trim()&&'Der ungesendete Entwurf wird beim Abschliessen verworfen.',key==='COMMENT'&&note.trim()].filter(Boolean).join('\n');
  Alert.alert(actions[key]+'?',summary,[{text:'Abbrechen',style:'cancel'},{text:actions[key],onPress:()=>issued===epoch.current&&!background.current&&run('action',[data.user,item,key,key==='COMMENT'?note.trim():''])}]);
 }
 const label=(v,size=15,color=ink,weight='500')=><Text style={{color,fontSize:size,fontWeight:weight,letterSpacing:size>=22?-0.8:0}}>{v}</Text>;
 const title=v=><Text accessibilityRole="header" style={{fontSize:29,fontWeight:'700',letterSpacing:-0.8,color:ink}}>{v}</Text>;
 const line={flexDirection:'row',alignItems:'center',gap:12};
 const field={backgroundColor:soft,borderRadius:16,minHeight:54,paddingHorizontal:16,color:ink,fontSize:16};
 const button=(v,onPress,disabled=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={({pressed})=>({backgroundColor:theme.bg,borderRadius:16,padding:17,alignItems:'center',opacity:disabled||pressed?0.6:1})}>{label(v,16,theme.fg,'700')}</Pressable>;
 const heading=(name,tab)=><View style={{...line,justifyContent:'space-between',marginTop:8}}>{label(name,21,ink,'700')}{tab!=null&&<Pressable accessibilityRole="button" accessibilityLabel={tab===1?"Alle Termine":"Alle Aktionen"} onPress={()=>navigate(tab)} style={{padding:12}}>{label('Alle →',14,sub)}</Pressable>}</View>;
 const row=(item,event)=><Pressable key={item.id} accessibilityLabel={[item.title,item.label,item.startAt?date(item):item.due?when(item.due):'',item.location,item.state&&states[item.state]].filter(Boolean).join(', ')} accessibilityRole="button" onPress={()=>{setNote(drafts.current.get(draftKey(data.user,item))||'');setDetail({item,event})}} style={({pressed})=>({...line,paddingVertical:16,borderBottomWidth:1,borderColor:soft,opacity:pressed?0.55:1})}>
  <View style={{width:46,height:50,borderRadius:14,backgroundColor:soft,alignItems:'center',justifyContent:'center'}}>
   {event?<>{label(clock.day(item.startAt),18,ink,'700')}{label(clock.month(item.startAt),11,sub)}</>:<Ionicons accessible={false} name={'checkbox-outline'} size={21} color={ink}/>}
  </View>
  <View style={{flex:1,gap:5}}>{label(item.title,16,ink,'600')}{label(item.label+(item.startAt?' · '+date(item):'')+(item.state?' · '+states[item.state]:item.due&&!item.startAt?' · '+when(item.due):''),13,sub)}</View>
  <Ionicons accessible={false} name="chevron-forward" size={16} color={sub}/>
 </Pressable>;
 const events=data?.events||[],first=events.find(e=>e.state!=='NO')||events[0],filtered=visible(events,filter,query);
 const related=require('./conflicts').otherInvitations(detail?.item,events);
 const queue=visible(data?.inbox||[],filter,'');
 const readOnlyTasks=data?.readOnlyTasks||[];
 const readOnly=data?.capabilities?.commands===false;
 function filters(items){
  const options=choices(items);
  if(options.length<2)return null;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
   {[{key:'',title:'Alle'},...options].map(({key:k,title:name})=><Pressable key={k||'all'} accessibilityRole="button" accessibilityState={{selected:k===filter}} onPress={()=>setFilter(k)} style={{backgroundColor:k===filter?theme.bg:soft,borderRadius:24,paddingHorizontal:16,minHeight:44,justifyContent:'center'}}>{label(name,14,k===filter?theme.fg:ink,'600')}</Pressable>)}
  </ScrollView>
 }
 const empty=label(data?.events?'Keine passenden Vereinstermine.':'Der Vereinskalender ist derzeit nicht verfügbar.',15,sub);
 const header=club&&<View style={{...line,paddingHorizontal:20,paddingVertical:14}}>
  {data.logo&&!badLogo?<Image alt="" accessible={false} source={{uri:data.logo}} resizeMode="contain" onError={()=>setBadLogo(true)} style={{width:46,height:46}}/>:<View style={{backgroundColor:theme.bg,borderRadius:12,padding:11}}>{label(club.name.split(/\s+/).slice(0,3).map(x=>x[0]).join('').toUpperCase(),16,theme.fg,'800')}</View>}
  <View style={{flex:1}}>{label(club.name,19,ink,'700')}</View>
  <Pressable accessibilityRole="button" accessibilityLabel={'Aktionen, '+data.count+' offen'} onPress={()=>navigate(2)} style={{padding:11,backgroundColor:soft,borderRadius:26}}><Ionicons accessible={false} name="notifications-outline" size={22} color={ink}/>{data.count>0&&<View style={{position:'absolute',top:4,right:4,width:10,height:10,borderRadius:5,backgroundColor:data.accent}}/>}</Pressable>
 </View>;
 return <SafeAreaView style={{flex:1,backgroundColor:paper}}>
 <StatusBar barStyle={dark?'light-content':'dark-content'}/>
 {hidden||busy&&!data?<View style={{flex:1,justifyContent:'center'}}><ActivityIndicator color={ink}/></View>:!data?
 <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:26,gap:16}}>
 {label('SportClubEvo   /   STAGE',14,sub,'700')}{title(locked?'Abmeldung ausstehend':recover?'Verbindung unterbrochen':'Willkommen zurück')}
 {error?<Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{fontSize:15,color:ink}}>{error}</Text>:label('Mit deinem Vereinskonto anmelden.',16,sub)}
 {locked?button('Abmeldung wiederholen',()=>run('out')):recover?<>{button('Erneut verbinden',()=>run('retry'))}
 <Pressable accessibilityRole="button" onPress={()=>run('out')} style={{padding:15,alignItems:'center'}}>{label('Sitzung beenden',15,sub)}</Pressable></>:<>
 <TextInput accessibilityLabel="E-Mail" value={email} onChangeText={setEmail} autoComplete="email" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" style={field} placeholder="E-Mail" placeholderTextColor={sub}/>
 <TextInput accessibilityLabel="Passwort" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" style={field} placeholder="Passwort" placeholderTextColor={sub} onSubmitEditing={()=>email.trim()&&password&&run('in')}/>
 {button('Anmelden',()=>run('in'),!email.trim()||!password)}
 <Pressable accessibilityRole="button" onPress={()=>run('out')} style={{padding:14,alignItems:'center'}}>{label('Gespeicherte Sitzung beenden',14,sub)}</Pressable></>}
 {privacy}</ScrollView></KeyboardAvoidingView>:<>
 {header}
 <ScrollView key={detail?.item.id||page} refreshControl={<RefreshControl refreshing={busy} onRefresh={()=>run('refresh')} tintColor={ink}/>} contentContainerStyle={{padding:21,gap:16,paddingBottom:54}}>
 {data.newer?label('Einige Funktionen benötigen eine neuere App-Version.',14,sub):null}
 {message?<Text accessibilityLiveRegion="polite" style={{fontSize:14,color:sub}}>{message}</Text>:null}
 {detail?<><Pressable accessibilityRole="button" onPress={()=>{epoch.current++;setNote('');setDetail(null)}} style={{paddingVertical:13}}>{label('‹  Zurück',16,sub)}</Pressable>
 {title(detail.item.title)}
 {label(detail.item.label,17,sub)}
 {detail.item.startAt?label(date(detail.item),18):null}{detail.item.startAt||detail.item.due?label(clock.timeZone,13,sub):null}
 {conflicts(detail.item).map(x=><Pressable accessibilityRole="button" key={x.id} onPress={()=>{epoch.current++;setNote('');setDetail({item:x,event:true})}} style={{backgroundColor:soft,borderRadius:14,padding:15,gap:6}}>{label('Zeitüberschneidung',15,ink,'700')}{label(x.label+' · '+x.title+' · '+when(x.startAt),14,sub)}</Pressable>)}
 {detail.item.location?<View style={{...line,padding:15,borderRadius:16,backgroundColor:soft}}><Ionicons accessible={false} name="location-outline" size={21} color={ink}/><Text selectable style={{color:ink,fontSize:16,flex:1}}>{detail.item.location}</Text></View>:null}
 {detail.item.ambiguous?label('Der Name ist nicht eindeutig. Bitte kläre die Zuordnung mit deinem Verein, bevor du antwortest.',15,sub):null}
 {detail.item.state?label(states[detail.item.state],17):null}
 {detail.item.due?label(detail.item.id.startsWith('move:')?'Vorgeschlagen · '+date({startAt:detail.item.due,endAt:detail.item.proposedEnd}):'Frist · '+when(detail.item.due),15,sub):null}
 {detail.item.id.startsWith('move:')&&detail.item.actions.length===1&&detail.item.actions[0]==='REJECTED'?label('Der Termin wurde geändert oder ist bereits verstrichen. Eine Bewilligung ist nicht mehr möglich.',15,sub):null}
 {related.length>0&&<View style={{gap:6}}>
 {label('Ebenfalls eingeladen',14,sub)}
 {related.map(x=><Pressable key={x.id} accessibilityRole="button" onPress={()=>{epoch.current++;setNote('');setDetail({item:x,event:true})}} style={{...line,backgroundColor:soft,borderRadius:14,padding:15,flexWrap:'wrap'}}>
 {label(x.label,15,ink,'600')}{label(states[x.state]||'Details',14,sub)}
 </Pressable>)}
 {label('Deine Antwort gilt nur für '+detail.item.label+'.',14,sub)}
 </View>}
 {detail.item.actions.includes('COMMENT')?<TextInput accessibilityLabel="Kommentar" maxLength={500} style={field} placeholder="Übergabe oder fehlendes Material" placeholderTextColor={sub} value={note} onChangeText={editNote}/>:null}
 {note.trim()?<Pressable accessibilityRole="button" onPress={()=>editNote('')} style={{paddingVertical:13}}>{label('Entwurf verwerfen',15,sub)}</Pressable>:null}
 {readOnly&&label('Nur zur Ansicht. Bearbeitungen sind in dieser mobilen Version noch nicht freigegeben.',14,sub)}
 {detail.item.actions.map(key=><View key={key}>{button(actions[key],()=>confirm(detail.item,key),busy||key==='COMMENT'&&!note.trim())}</View>)}</>:
 page===0?<>{title('Hallo '+data.user.first)}{label(clock.today(),15,sub)}
 {first?<Pressable accessibilityRole="button" onPress={()=>setDetail({item:first,event:true})} style={{backgroundColor:theme.bg,padding:23,borderRadius:26,gap:10,overflow:'hidden'}}>
 <View style={{position:'absolute',right:-75,top:-105,width:245,height:245,borderRadius:135,borderWidth:32,borderColor:theme.fg,opacity:0.07}}/>
 {label('DEIN NÄCHSTER TERMIN',12,theme.fg,'700')}<View style={{height:29}}/>{label(first.title,26,theme.fg,'700')}{label(date(first),16,theme.fg)}
 {label(first.label,14,theme.fg)}{first.location?label(first.location,14,theme.fg):null}<View style={{...line,marginTop:10}}>{label('Details',15,theme.fg,'700')}<Ionicons accessible={false} name="arrow-forward" size={18} color={theme.fg}/></View></Pressable>:empty}
 {events.length>1&&<>{heading('Demnächst',1)}<View>{events.filter(e=>e.id!==first.id).slice(0,3).map(e=>row(e,true))}</View></>}
 {heading(readOnly?'Meine Aufgaben':'Aktionen',2)}{readOnly?readOnlyTasks.length?row(readOnlyTasks[0],false):label('Keine zugewiesenen Aufgaben in dieser Ansicht.',15,sub):data.inbox.length?row(data.inbox[0],false):label(data.newer?'Keine weiteren unterstützten Aktionen.':'Alles erledigt.',15,sub)}</>:
 page===1?<>{title('Meine Termine')}{label('Zeitzone · '+clock.timeZone,13,sub)}{filters(events)}<TextInput style={field} accessibilityLabel="Termine suchen" placeholder="Name, Team, Ort oder Termin" placeholderTextColor={sub} value={query} onChangeText={setQuery}/><View>{filtered.length?filtered.map(e=>row(e,true)):empty}</View></>:
 page===2?<>{title(readOnly?'Meine Aufgaben':'Aktionen')}{readOnly?<>{label('Nur zur Ansicht · '+readOnlyTasks.length+' zugewiesen',14,sub)}<View>{readOnlyTasks.length?readOnlyTasks.map(m=>row(m,false)):label('Keine zugewiesenen Aufgaben in dieser Ansicht.',15,sub)}</View></>:<>{label(queue.length+' offen',14,sub)}{filters(data.inbox)}<View>{queue.length?queue.map(m=>row(m,false)):label(data.newer?'Keine weiteren unterstützten Aktionen.':'Alles erledigt.',15,sub)}</View></>}</>:
 <>{title('Mein Profil')}<View style={{padding:20,borderRadius:20,backgroundColor:soft,gap:9}}>{label(data.user.first,21,ink,'700')}{label(club.name,16,sub)}</View>{privacy}{button('Abmelden',()=>run('out'),busy)}{readOnly&&label('Eigene Termine und zugewiesene Aufgaben · Familienzugriff und mobile Bearbeitungen noch nicht freigegeben.',14,sub)}{label('SportClubEvo · STAGE',13,sub)}</>}
 </ScrollView>
 <View style={{...line,gap:0,borderTopWidth:1,borderTopColor:soft}}>{pages.map((n,i)=><Pressable key={n} accessibilityRole="tab" accessibilityLabel={n} accessibilityState={{selected:i===page}} onPress={()=>navigate(i)} style={{flex:1,alignItems:'center',gap:5,paddingVertical:12}}>
 <View style={{paddingHorizontal:15,paddingVertical:5,borderRadius:20,backgroundColor:i===page?theme.bg:paper}}><Ionicons accessible={false} name={symbols[i]} size={21} color={i===page?theme.fg:sub}/></View>{label(n,12,i===page?ink:sub,i===page?'700':'500')}</Pressable>)}</View>
 </>}
 </SafeAreaView>
}
