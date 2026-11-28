import { notFound } from "next/navigation";
import SharePage from "../../../components/SharePage";
import { activeWorld } from "../../../lib/active-world";
import { DEMO_PROJECT } from "../../../lib/demo";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your heat pump plan · Plenum" };
export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ result?: string; ask?: string | string[] }>;
}) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  if (id !== DEMO_PROJECT) notFound();
  const ask = q.ask === undefined ? undefined : [q.ask].flat().join(",");
  const asks = ask === undefined ? undefined : ask === "0" ? [] : ask.split(",");
  return <SharePage world={await activeWorld()} withResult={q.result !== "0"} asks={asks} />;
}
