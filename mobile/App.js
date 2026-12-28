import React, { useState } from 'react';
import { Pressable, ScrollView, StatusBar, Text, View, StyleSheet } from 'react-native';
import { events, options, schedule } from './schedule.mjs';

function Choices({ items, value, onSelect, label }) {
  return <View style={s.row}>
    {items.map(item => {
      const selected = value === item;
      return <Pressable key={item} accessibilityRole="button"
        accessibilityLabel={label + ', ' + item} accessibilityState={{ selected }}
        onPress={() => onSelect(item)}
        style={({ pressed }) => [s.button, selected && s.selected, pressed && { opacity: 0.65 }]}>
        <Text style={[s.choice, selected && { color: 'white' }]}>{item}</Text>
      </Pressable>;
    })}
  </View>;
}

export default function App() {
  const [team, setTeam] = useState('Alle');
  const [answers, setAnswers] = useState({});
  const list = schedule(team, answers);
  return <ScrollView style={{ backgroundColor: '#f6f7f9' }}
    contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.page}>
    <StatusBar barStyle="dark-content" />
    <Text style={s.brand}>SportClubEvo   /   Demo</Text>
    <Text accessibilityRole="header" style={s.title}>Meine Termine</Text>
    <Text style={s.body}>Noch offen · {list.filter(e => e.status === 'Offen').length}</Text>
    <Choices items={['Alle', ...new Set(events.map(e => e.team))]}
      label="Team" value={team} onSelect={setTeam} />
    <Text style={s.note}>Beispieldaten · Deine Antworten bleiben nur bis zum Neustart in der App. Es wird nichts versendet.</Text>
    {list.map(e => <View style={s.card} key={e.id}>
      <Text style={s.brand}>{e.team}   /   {e.status}</Text>
      <Text accessibilityRole="header" style={s.heading}>{e.title}</Text>
      <Text style={s.body}>{e.time}</Text>
      <Text style={s.note}>{e.place}</Text>
      <Choices items={options} label={e.team + ' ' + e.title} value={e.status}
        onSelect={status => setAnswers(prev => ({ ...prev, [e.id]: status }))} />
    </View>)}
  </ScrollView>;
}

const s = StyleSheet.create({
  page: { width: '100%', maxWidth: 620, alignSelf: 'center', padding: 18,
    paddingTop: (StatusBar.currentHeight || 44) + 20, paddingBottom: 64, gap: 14 },
  brand: { color: '#93451f', fontWeight: '700', fontSize: 15 },
  title: { color: '#132b3e', fontSize: 32, fontWeight: '800' },
  heading: { color: '#132b3e', fontSize: 22, fontWeight: '700' },
  body: { color: '#203849', fontSize: 16, lineHeight: 23 },
  note: { color: '#516574', fontSize: 14, lineHeight: 21 },
  card: { backgroundColor: 'white', padding: 16, borderRadius: 18, gap: 9 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 5 },
  button: { flexGrow: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 10, backgroundColor: '#edf0f4', borderRadius: 12 },
  selected: { backgroundColor: '#142e42' },
  choice: { color: '#142e42', fontWeight: '600' }
});
