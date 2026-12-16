"use client";
import {createContext,useContext,useEffect,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {localDay,type SeasonWindow} from "@/lib/finance/finance-season";

const Context=createContext<(SeasonWindow & {day:string})|null>(null);
export function useSeason(){return useContext(Context)}
export function SeasonProvider({season,zone,day,children}:{season:SeasonWindow;zone:string|null;day:string;children:ReactNode}){
  const router=useRouter();
  useEffect(()=>{
    const check=()=>{if(!document.hidden&&localDay(new Date(),zone)!==day)router.refresh()};
    const timer=setInterval(check,60000);
    document.addEventListener("visibilitychange",check);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",check)};
  },[day,zone,router]);
  return <Context.Provider value={{...season,day}}>{children}</Context.Provider>
}
