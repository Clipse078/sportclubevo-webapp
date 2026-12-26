import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import Operations from "@/lib/club-operations/Operations";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { notice, q, item, inbox, templates } = await searchParams;
  return (
    <SceWorkspaceChrome
      className="sce-premium-workspace mx-auto w-full max-w-[1200px] min-w-0"
      header={{ title: "Formulare & Freigaben" }}
      density="dense"
    >
      <Operations
        kind="request"
        notice={typeof notice === "string" ? notice : undefined}
        q={typeof q === "string" ? q : ""}
        item={typeof item === "string" ? item : ""}
        expanded={templates === "1"}
        inbox={inbox === "1"}
      />
    </SceWorkspaceChrome>
  );
}
