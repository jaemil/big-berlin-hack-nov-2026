import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import SharePage from "../../../components/SharePage";
import ShareGate from "../../../components/ShareGate";
import { activeWorld } from "../../../lib/active-world";
import { VISIT_ID } from "../../../lib/backend";
import { DEMO_PROJECT, projects } from "../../../lib/demo";
import { checkPass, customerPhone, maskPhone, passCookie, verifyEnabled } from "../../../lib/share-verify";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your heat pump plan · Plenum" };
export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ result?: string; ask?: string | string[] }>;
}) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  if (id !== DEMO_PROJECT) notFound();
  if (verifyEnabled() && !checkPass(id, (await cookies()).get(passCookie(id))?.value)) {
    const project = projects.find((p) => p.id === id)!;
    const phone = await customerPhone(VISIT_ID);
    return <ShareGate project={id} customer={project.customer} address={project.address} phone={phone ? maskPhone(phone) : undefined} />;
  }
  const ask = q.ask === undefined ? undefined : [q.ask].flat().join(",");
  const asks = ask === undefined ? undefined : ask === "0" ? [] : ask.split(",");
  return <SharePage world={await activeWorld()} withResult={q.result !== "0"} asks={asks} />;
}
