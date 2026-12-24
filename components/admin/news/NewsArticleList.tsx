"use client";

import { WebsiteContentDirectory } from "@/components/admin/pages/WebsiteContentDirectory";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import NewsStatusBadge from "@/components/admin/news/NewsStatusBadge";

type NewsArticleListProps = {
  canDelete?: boolean;
  canPublish?: boolean;
  readOnly?: boolean;
};

export default function NewsArticleList(props: NewsArticleListProps) {
  return (
    <WebsiteContentDirectory
      {...props}
      kind="news"
      Badge={NewsStatusBadge}
      icon={<ProductDomainSceIcon name="news" size={48} />}
    />
  );
}
