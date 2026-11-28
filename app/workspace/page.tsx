import Workspace from "../../components/Workspace";
import { activeWorld } from "../../lib/active-world";

export const dynamic = "force-dynamic";
export default async function Page() {
  return <Workspace world={await activeWorld()} />;
}
