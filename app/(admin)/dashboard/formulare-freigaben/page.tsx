import Operations from "@/lib/club-operations/Operations";
export const dynamic = "force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const {notice,q,item,inbox}=await searchParams;
 return <Operations kind="request" notice={typeof notice==="string"?notice:undefined}
   q={typeof q==="string"?q:""} item={typeof item==="string"?item:""} inbox={inbox==="1"}/>;
}
