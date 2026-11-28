import Project from "../../../components/project/Project";
import { activeWorld } from "../../../lib/active-world";

export const dynamic = "force-dynamic";
export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ id }, { view }, world] = await Promise.all([params, searchParams, activeWorld()]);
  return <Project id={id} world={world} initialView={view} />;
}
