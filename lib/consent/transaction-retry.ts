/** Recognise retry-safe transaction aborts without matching private error messages. */
export function isConsentSerializationFailure(error:unknown):boolean{
 if(!error||typeof error!=="object"||!("code" in error))return false;
 if(error.code==="P2034")return true;
 if(error.code!=="P2010"||!("meta" in error)||!error.meta||typeof error.meta!=="object"||!("code" in error.meta))return false;
 return error.meta.code==="40001"||error.meta.code==="40P01";
}
