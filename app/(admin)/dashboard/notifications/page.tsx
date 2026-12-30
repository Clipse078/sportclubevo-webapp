import Link from "next/link";
import { buttonVariants } from "@/components/ui/Button";
import { PageShell } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import NotificationCenterClient from "@/components/admin/notifications/NotificationCenterClient";
import { listNotificationsForUser } from "@/lib/notifications/read-service";
import { getNotificationRecipientContext } from "@/lib/notifications/server-context";
import { notificationFilterHref, parseNotificationFilter, parseNotificationPage } from "@/lib/notifications/inbox-filter";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

type SearchParams = { view?: string; page?: string };

type Props = { searchParams?: Promise<SearchParams> };

export default async function NotificationsPage({ searchParams }: Props) {
  const ctx = await getNotificationRecipientContext();
  if (!ctx) redirect("/login");

  const params = searchParams ? await searchParams : {};
  const filter = parseNotificationFilter(params.view);
  const page = parseNotificationPage(params.page);

  const { items, totalCount, unreadCount, pageCount } = await listNotificationsForUser({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    filter,
    page,
  });

  if (page > pageCount) redirect(notificationFilterHref(filter, pageCount));

  return (
    <PageShell>
      <SceWorkspaceChrome
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Kommunikation", href: "/dashboard/communication" },
          { label: "Benachrichtigungen" },
        ]}
        header={{
          eyebrow: "Kommunikation",
          title: "Benachrichtigungen",
          description:
            "Persönliche Aktualisierungen – unabhängig von offenen Aufgaben.",
          secondaryActions: <Link href="/dashboard/account?bereich=mitteilungen#notification-preferences" prefetch={false} aria-label="Benachrichtigungseinstellungen" className={buttonVariants({ variant: "secondary", size: "default", className: "min-h-11" })}>Einstellungen</Link>,
        }}
      >
        <NotificationCenterClient
          items={items}
          filter={filter}
          page={page}
          pageCount={pageCount}
          totalCount={totalCount}
          unreadCount={unreadCount}
        />
      </SceWorkspaceChrome>
    </PageShell>
  );
}
