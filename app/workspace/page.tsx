import { redirect } from "next/navigation";
import { DEMO_PROJECT } from "../../lib/demo";
export default function Page() {
  redirect(`/projects/${DEMO_PROJECT}`);
}
