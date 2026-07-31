import { auth } from "@/auth";
import { Home } from "@/components/home/Home";

export default async function HomePage() {
  const session = await auth();
  const userLabel = session?.user?.name || session?.user?.email?.split("@")[0] || "Player";

  return <Home userLabel={userLabel} />;
}
