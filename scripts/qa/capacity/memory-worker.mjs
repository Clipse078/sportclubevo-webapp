import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
const require=createRequire(import.meta.url)
assert.equal(process.argv[2],'--isolated-qa')
assert(!process.env.VERCEL && !process.env.DATABASE_URL && !process.env.DB_INPUT && !process.env.TEST_DATABASE_URL)
const memory=await PGlite.create('memory://')
const server=new PGLiteSocketServer({db:memory,host:'127.0.0.1',port:0,maxConnections:12})
let db
try{
 await memory.exec(readFileSync(process.env.SCE_MEMORY_SCHEMA,'utf8'))
 await server.start()
 const host=server.getServerConn()
 assert.match(host,/^127\.0\.0\.1:[1-9]\d*$/)
 const connectionString='postgresql://postgres@'+host+'/postgres?sslmode=disable'
 const pin=randomUUID()
 Object.assign(process.env,{DATABASE_URL:connectionString,SCE_MEETING_READER:"1",SCE_CAPACITY_TRIAL:"1",SCE_DATA_ENVIRONMENT:"PREVIEW",SCE_ISOLATED_PREVIEW_FINGERPRINT:pin,SCE_DATA_DATABASE_FINGERPRINT:pin,VERCEL_ENV:"preview"})
 const sessions=require('./capacity-sessions.cjs')
 assert.equal(require('@/auth').auth,sessions.auth)
 assert.equal(require('@/lib/db/reader-factory').PrismaClient,require('sce-meeting-reader').PrismaClient)
 const {PrismaPg}=require('@prisma/adapter-pg')
 db=new (require('@prisma/client').PrismaClient)({adapter:new PrismaPg({connectionString,max:1})})
 const prefix='memory-'+randomUUID(),perm=prefix+'-view',role=t=>t+'-read'
 const clubs=Array.from({length:4},(_,i)=>prefix+'-club-'+i)
 const actors=Array.from({length:100},(_,i)=>({id:prefix+'-u-'+i,tenantId:clubs[process.argv.includes('--skew')?Math.max(0,Math.floor(i/10)-6):i%4]}))
 await db.tenant.createMany({data:clubs.map(id=>({id,key:id,name:id}))})
 await db.user.createMany({data:actors.map(({id,tenantId})=>({id,tenantId,email:id+'@example.invalid',passwordHash:'!',firstName:'Synthetic',lastName:'Reader'}))})
 await db.tenantMembership.createMany({data:actors.map(({id,tenantId})=>({id:id+'-member',tenantId,userId:id}))})
 await db.role.createMany({data:clubs.map(t=>({id:role(t),key:role(t),name:'Reader',tenantId:t,scope:'TENANT',canAccessVereinsleitung:true}))})
 await db.permission.create({data:{id:perm,key:'meetings.view',name:'Read',grantableByAdmin:true,module:'MEETINGS',scope:'TENANT'}})
 await db.rolePermission.createMany({data:clubs.map(t=>({roleId:role(t),permissionId:perm}))})
 await db.userRole.createMany({data:actors.map(({id,tenantId})=>({id:id+'-grant',roleId:role(tenantId),tenantId,userId:id}))})
 const observe=[]
 for(const fn of ['warn','info']){
  const log=console[fn]
  console[fn]=(k,v)=>{if(k==='[SCE-CAPACITY]')observe.push(typeof v==='string'?JSON.parse(v):v);else if(k==='[SCE-READER]')log(k,v)}
 }
 const {mixedScenario}=await import('./mixed.mjs')
 const mixed=mixedScenario({db,clubs,prefix,actors,role,observe})
 await mixed.seed()
 let active=0,peak=0,handlers=0,peakHandlers=0
 async function visit(a,status=200){
  const start=performance.now()
  peak=Math.max(peak,++active)
  try{
   const response=await sessions.store.run({user:{id:a.id,effectiveUserId:a.id,activeTenantId:a.tenantId}},async()=>{
    peakHandlers=Math.max(peakHandlers,++handlers)
    try{return await mixed.handle()}finally{handlers--}
   })
   assert.equal(response.status,status)
   if(status===200)mixed.verify(a,await response.json())
   return Math.round(performance.now()-start)
  }finally{active--}
 }
 await mixed.run(visit,()=>[peak,peakHandlers])
} catch(error){
 console.log('failure',error.name,error.code,String(error.message).slice(-320))
 process.exitCode=1
} finally{
 await db?.$disconnect()
 if(globalThis.prismaPool)await globalThis.prismaPool.end()
 await server.stop()
 await memory.close()
 console.log('memory closed')
}
