const test=require('node:test'),assert=require('node:assert/strict');
const {readWork,supported}=require('../contract');
const base={id:'reply:TRAINING:x:p',version:'1',title:'Training',label:'Family',startAt:'2027-01-02T17:00:00Z',actions:['YES','NO'],state:'OPEN'};
test('legacy envelope and additive metadata remain readable',()=>{
 assert.deepEqual(readWork({items:[base]}),{items:[base],newer:false});
 assert.equal(readWork({contractVersion:1,extra:true,items:[{...base,extra:1}]}).items[0].title,base.title)
});
test('unknown features do not become actionable',()=>{
 const result=readWork({items:[{id:'future:1'}, {...base,actions:['YES','APPROVED','FUTURE']}]});
 assert.equal(result.newer,true);assert.deepEqual(result.items[0].actions,['YES']);assert.equal(result.items.length,1);
 assert.equal(supported(base,'APPROVED'),false)
});
test('unrecognised response state does not offer old actions',()=>{
 const result=readWork({items:[{...base,state:'FUTURE'}]});
 assert.equal(result.newer,true);assert.deepEqual(result.items[0].actions,[])
});
test('invalid card or duplicate key is rejected',()=>{
 for(const items of [[base,base],[null],[{...base,title:null}],[{...base,startAt:'bad'}],[{...base,actions:null}]])assert.throws(()=>readWork({items}),{code:502})
});
test('breaking change requires upgrade',()=>assert.throws(()=>readWork({contractVersion:2,items:[]}),{code:426}));
