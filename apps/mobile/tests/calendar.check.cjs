const test=require('node:test'),assert=require('node:assert/strict');
const {calendar,visible}=require('../calendar');
const swiss=calendar('Europe/Zurich');
test('club time crosses UTC day boundary',()=>assert.equal(+swiss.day('2027-01-04T23:30:00Z'),5));
test('spring clock change is applied to both endpoints',()=>{
 const result=swiss.date({startAt:'2027-03-28T00:30:00Z',endAt:'2027-03-28T01:30:00Z'});
 assert.match(result,/01:30.*03:30/);
});
test('all-day event has no invented time',()=>{
 const text=swiss.date({startAt:'2027-01-05T00:00:00Z',allDay:true});
 assert.match(text,/Ganztägig/);assert.doesNotMatch(text,/:00/)
});
test('unknown zone uses explicit UTC',()=>assert.equal(calendar('missing/test').timeZone,'UTC'));
test('event crossing midnight shows both dates',()=>{
 const v=swiss.date({startAt:'2027-01-04T22:00:00Z',endAt:'2027-01-05T01:00:00Z'});
 assert.match(v,/4.*23:00.*5.*02:00/)
});
test('filters separate relatives and trainer assignments',()=>{
 const rows=[{id:'reply:TRAINING:one:p',title:'Training',label:'Mila · F2'},{id:'coach:TRAINING:one',title:'Training',label:'Trainerteam · F2'}];
 assert.deepEqual(visible(rows,'Teilnahme','F2'),[rows[0]]);
 assert.deepEqual(visible(rows,'Trainerteam','Mila'),[]);
 assert.deepEqual(visible(rows,'','f2'),rows);
});

test('children sharing a name and a parent with two teams',()=>{
 const {choices}=require('../calendar');
 const rows=[{id:'reply:TRAINING:a:one',label:'Alex · F2'},{id:'reply:TRAINING:b:two',label:'Alex · U12'},{id:'reply:MATCH:c:one',label:'Alex · U11'},{id:'coach:TRAINING:a',label:'F2 · Trainerteam'}];
 const chips=choices(rows);
 assert.deepEqual(chips.map(c=>c.title),['Alex · F2','Alex · U12','Trainerteam']);
 assert.deepEqual(visible(rows,chips[0].key,''),[rows[0],rows[2]]);
 assert.deepEqual(visible(rows,chips[1].key,''),[rows[1]]);
 assert.deepEqual(choices([]),[]);
});
