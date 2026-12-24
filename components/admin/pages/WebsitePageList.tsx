"use client";

import { WebsiteContentDirectory } from "@/components/admin/pages/WebsiteContentDirectory";
import { PageSceIcon } from "@/components/icons/domain-sce-icon-components";
import WebsitePageStatusBadge from "@/components/admin/pages/WebsitePageStatusBadge";

export default function WebsitePageList({ canDelete = false }: { canDelete?: boolean }) {
  return (
    <WebsiteContentDirectory
      kind="pages"
      canDelete={canDelete}
      canPublish
      Badge={WebsitePageStatusBadge}
      icon={<PageSceIcon className="h-10 w-10" />}
    />
  );
}
