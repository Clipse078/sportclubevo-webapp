import {describe,it,expect} from "vitest";
import {articlePhotoRef,articlePhotoUrl,isArticlePhotoMime,ARTICLE_PHOTO_MAX_BYTES} from "./article-photo";
describe("pinned private article photo",()=>{
  it("only permits exact safe document and version identifiers",()=>{
    expect(articlePhotoUrl({documentId:"doc",versionId:"v-1"})).toBe("/api/workspace/documents/doc/preview?versionId=v-1&materialPhoto=1");
    for(const value of [{documentId:"https://foreign.example",versionId:"x"},{documentId:"doc",versionId:"../other"},{documentId:"doc",versionId:""}])expect(articlePhotoRef(value)).toBeNull();
  });
  it("restricts image types and size",()=>{
    expect(isArticlePhotoMime("image/png",1024)).toBe(true);
    for(const mime of ["image/svg+xml","image/gif","text/html","application/pdf"])expect(isArticlePhotoMime(mime,1024)).toBe(false);
    expect(isArticlePhotoMime("image/png",ARTICLE_PHOTO_MAX_BYTES+1)).toBe(false);
  });
});
