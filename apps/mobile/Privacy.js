import React,{useState,useEffect} from 'react';
import {Modal,Pressable,Text,ScrollView,View} from 'react-native';
import {SafeAreaView,SafeAreaProvider} from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
const {approvalLabel}=require('./client');
const sections=[
 ['Anmeldung','Die App sendet deine E-Mail-Adresse und dein Passwort zur Anmeldung an SportClubEvo. Die Sitzung kann auf diesem Gerät gespeichert bleiben. Melde dich auf gemeinsam genutzten Geräten ab.'],
 ['Verein und Familie','Dein Verein ordnet dir Teams und Aufgaben zu. Bei verknüpften Kindern zeigt die App deren Namen, Termine und Rückmeldungen. Antworten werden deinem Vereinskonto zugeordnet.'],
 ['Wer sieht meine Angaben?','Berechtigte Personen im Verein können Rückmeldungen und Aufgaben einsehen. Kommentare sind für Personen mit Zugriff auf die Aufgabe sichtbar. Bitte trage keine Gesundheitsdaten ein.'],
 ['Deine Wahl','Diese Version fordert keinen Zugriff auf Standort, Kontakte oder Fotos an. Das Öffnen dieser Erklärung erteilt keine Einwilligung zur Veröffentlichung von Bildern oder Videos.'],
 ['Auskunft und Berichtigung','Für Auskunft, Berichtigung oder Löschung wende dich an die Geschäftsstelle deines Vereins.']
];
export default function Privacy({api,user,club,ink,sub,paper,soft}){
 const scope=JSON.stringify([user?.id,user?.membership,user?.club?.id,user?.club?.key]);
 return <ScopedPrivacy key={scope} {...{api,user,club,ink,sub,paper,soft}}/>;
}
function ScopedPrivacy({api,user,club,ink,sub,paper,soft}){
 const [visible,show]=useState(false);
 const [result,setResult]=useState(null),[retry,setRetry]=useState(0);
 useEffect(()=>{
  let active=true;
  if(visible&&user)api.privacy(user).then(notice=>{if(active)setResult({notice,user,retry})}).catch(error=>{if(active)setResult({error:error?.code!==404,user,retry})});
  return ()=>{active=false};
 },[visible,user,api,retry]);
 const dismiss=()=>{setResult(null);show(false)};
 const current=result?.user===user&&result?.retry===retry?result:null;
 const n=current?.notice;
 const block=(title,body)=><View key={title} style={{gap:6,borderTopWidth:1,borderColor:soft,paddingTop:14}}>
  <Text accessibilityRole="header" style={{color:ink,fontSize:17,fontWeight:'600'}}>{title}</Text>
  <Text selectable style={{color:sub,fontSize:15,lineHeight:23}}>{body}</Text></View>;

 return <><Pressable accessibilityRole="button" onPress={()=>{setResult(null);show(true)}} style={{minHeight:48,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8}}>
 <Ionicons accessible={false} name="shield-checkmark-outline" size={17} color={sub}/><Text style={{flexShrink:1,fontSize:14,color:sub}}>Datenschutzerklärung</Text></Pressable>
 {visible&&<Modal visible animationType="slide" onRequestClose={dismiss}>
 <SafeAreaProvider><SafeAreaView style={{flex:1,backgroundColor:paper}}>
 <View style={{flexDirection:'row',alignItems:'center',paddingHorizontal:20}}>
 <Text style={{color:sub,flex:1}}>{club||'SportClubEvo'} · STAGE</Text>
 <Pressable accessibilityRole="button" onPress={dismiss} style={{padding:15}}><Text style={{color:ink,fontWeight:'600'}}>Fertig</Text></Pressable></View>
 <ScrollView contentContainerStyle={{padding:22,gap:16,paddingBottom:50}}>
 <Text accessibilityRole="header" style={{flexShrink:1,color:ink,fontSize:24,fontWeight:'700',letterSpacing:-0.8}}>Datenschutzerklärung</Text>
 {user?(!current?<Text style={{color:sub}}>Vereinshinweise werden geladen …</Text>:n?<>

 {block('Verantwortlich',n.controller)}
 {block('Datenschutz im Verein',n.privacyNotice)}
 {n.authorityNotice!==n.privacyNotice&&block('Erklärungsberechtigung',n.authorityNotice)}
 {block('Widerruf',n.withdrawal)}
 <Text style={{color:sub}}>Freigegebener Stand · {approvalLabel(n.approvedAt)}</Text>
 <Text style={{color:sub}}>Das Lesen dieser Hinweise erteilt keine Einwilligung.</Text>
 </>:<View style={{gap:8}}><Text style={{color:sub}}>{current.error?'Vereinshinweise konnten nicht geladen werden.':'Derzeit ist keine eindeutige, freigegebene Vereinsfassung verfügbar.'}</Text>
 <Pressable accessibilityRole="button" style={{paddingVertical:14}} onPress={()=>setRetry(v=>v+1)}><Text style={{color:ink}}>Erneut laden</Text></Pressable></View>):<Text style={{color:sub}}>Freigegebene Vereinshinweise können nach der Anmeldung geladen werden. Ohne Vereinszuordnung wird keine fremde Fassung angezeigt.</Text>}
 <Text accessibilityRole="header" style={{color:ink,fontSize:21,fontWeight:'700'}}>Nutzung der App</Text>
 <Text style={{color:sub,fontSize:15,lineHeight:22}}>Die App verwendet dein Vereinskonto, um dir deine Termine zu zeigen und deine Antworten an den Verein zu übermitteln.</Text>
 {sections.map(([title,body])=><View key={title} style={{gap:6,borderTopWidth:1,borderColor:soft,paddingTop:14}}>
 <Text accessibilityRole="header" style={{color:ink,fontSize:17,fontWeight:'600'}}>{title}</Text><Text style={{color:sub,fontSize:15,lineHeight:23}}>{body}</Text></View>)}
 <Text style={{backgroundColor:soft,color:sub,padding:15,borderRadius:14,lineHeight:20}}>App-Hinweise · vorläufige Information für STAGE, keine freigegebene rechtliche Datenschutzerklärung. Die verbindliche Vereinsfassung wird separat angezeigt, sofern sie freigegeben ist.</Text>
 </ScrollView></SafeAreaView></SafeAreaProvider></Modal>}</>
}
