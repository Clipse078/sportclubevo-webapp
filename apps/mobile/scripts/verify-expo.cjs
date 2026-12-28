// Only project-local binaries. No npx downloads or cloud build.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
process.chdir(root);
const pkg=require('../package.json');
const missing=Object.keys(pkg.dependencies).filter(name=>!fs.existsSync(path.join(root,'node_modules',name,'package.json')));
if(missing.length){console.error('Missing native packages:',missing.join(', '));process.exit(1)}
const expo=path.resolve('node_modules/expo/bin/cli');
for(const args of [['install','--check'],['config','--type','public'],['export','--platform','all','--output-dir','dist-native']]){
 const result=spawnSync(process.execPath,[expo,...args],{stdio:'inherit',env:{...process.env,EXPO_OFFLINE:'1',EXPO_NO_TELEMETRY:'1',CI:'1'}});
 if(result.status!==0)process.exit(result.status||1)
}
