import Project from "../../../components/project/Project";
import { activeWorld, loadWorld } from "../../../lib/active-world";

export const dynamic = "force-dynamic";
export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ id }, { view }, world, stairwell] = await Promise.all([params, searchParams, activeWorld(), loadWorld("stairwell")]);
  return <Project id={id} world={world} worlds={{ stairwell }} initialView={view} />;
}
