import Operations from "@/lib/club-operations/Operations";
export const dynamic = "force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{notice?:string;q?:string}>}){
 const {notice,q}=await searchParams;
 return <Operations kind="request" notice={typeof notice==="string"?notice:undefined} q={typeof q==="string"?q:""}/>;
}
