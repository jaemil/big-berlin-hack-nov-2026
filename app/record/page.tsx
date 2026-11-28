import Capture from "../../components/Capture";
import { activeWorld } from "../../lib/active-world";

export const dynamic = "force-dynamic";
export default async function Page() {
  return <Capture world={await activeWorld()} />;
}
