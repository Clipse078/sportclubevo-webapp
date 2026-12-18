import {test} from 'node:test';
import assert from 'node:assert/strict';
import {availableMemberImportSources as sources} from '../people/member-import-sources.ts';
test('CSV stays available without a provider or integration',()=>assert.deepEqual(sources(),['csv']));
test('country does not enable a source adapter',()=>{
 for(const countryCode of ['CH','GB','US','NL'])assert.deepEqual(sources({countryCode}),['csv']);
});
test('Clubcorner requires an explicit enabled integration',()=>{
 assert.deepEqual(sources({clubcornerEnabled:true}),['csv','clubcorner']);
 for(const clubcornerEnabled of [false,undefined,null,'true'])assert.deepEqual(sources({clubcornerEnabled}),['csv']);
});
