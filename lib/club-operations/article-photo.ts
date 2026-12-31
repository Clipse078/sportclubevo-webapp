/** An article photo is only a pinned private Workspace version, never a URL
 * or a public object key. The user must have independent document access. */
export type ArticlePhotoRef={documentId:string;versionId:string};
export const ARTICLE_PHOTO_MIMES=["image/jpeg","image/png","image/webp"] as const;
export const ARTICLE_PHOTO_MAX_BYTES=512*1024;
const id=/^[\w-]{1,110}$/;
export function articlePhotoRef(value:unknown):ArticlePhotoRef|null{
  if(!value||typeof value!=="object")return null;
  const v=value as ArticlePhotoRef;
  return typeof v.documentId==="string"&&id.test(v.documentId)&&typeof v.versionId==="string"&&id.test(v.versionId)?{documentId:v.documentId,versionId:v.versionId}:null;
}
export function isArticlePhotoMime(mime:string,size:number){
  return (ARTICLE_PHOTO_MIMES as readonly string[]).includes(mime)&&Number.isSafeInteger(size)&&size>0&&size<=ARTICLE_PHOTO_MAX_BYTES;
}
export function articlePhotoUrl(value:ArticlePhotoRef){
  const ref=articlePhotoRef(value);if(!ref)throw Error("Bild prüfen");
  return "/api/workspace/documents/"+encodeURIComponent(ref.documentId)+"/preview?"+new URLSearchParams({versionId:ref.versionId,materialPhoto:"1"});
}
