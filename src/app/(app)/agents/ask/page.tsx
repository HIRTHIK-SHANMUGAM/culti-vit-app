import { requirePage } from "@/server/auth";
import { EXAMPLE_PROMPTS } from "@/server/agents/chief";
import { AskView } from "./view";

export const metadata = { title: "Ask FibreFlow · FibreFlow" };

export default async function AskPage() {
  const user = await requirePage("ai:view");
  return <AskView prompts={EXAMPLE_PROMPTS} userName={user.name.split(" ")[0]} />;
}
