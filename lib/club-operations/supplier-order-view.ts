import type {CanonicalCartReceipt,OrderArticle} from "./supplier-order";
export type ReceiptChoice=CanonicalCartReceipt&{title:string};
export type OrderSummary={id:string;revision:number;externalReference:string;currency:string;amountMinor:number;commitmentId:string;articles:OrderArticle[];receipts:ReceiptChoice[];deliveryReferences:string[];documentary:(CanonicalCartReceipt&{href:string;bill:{number:string;status:string}|null;invalidReference:boolean})[];complete:boolean};
export type OrderRegister={page:number;hasNext:boolean;moreCommitments:boolean;orders:OrderSummary[];commitments:{id:string;title:string;supplierId:string;amountMinor:number;currency:string}[]};
export type LoadCommitments=(page:number)=>Promise<Pick<OrderRegister,"commitments"|"moreCommitments">|null>;
