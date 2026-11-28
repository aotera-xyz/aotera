import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { ClientOnly } from "@/components/owner/ClientOnly";
import { DeployPanel } from "@/components/owner/DeployPanel";

export const metadata: Metadata = { title: "Deploy", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

// Owner tool, local only: on any public host this route is a 404.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export default async function DeployPage() {
  const host = (await headers()).get("host") ?? "";
  if (!LOCAL_HOST.test(host)) notFound();
  return (
    <>
      <PageHead label="Owner tool · localhost only" title="Deploy the scenario ledger" lead="One transaction from your own wallet. No constructor arguments, no admin, no funds." />
      <ClientOnly>
        <DeployPanel />
      </ClientOnly>
    </>
  );
}
