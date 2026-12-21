import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { isUsingMockDb } from "@/lib/prisma";
import { AppShell } from "@/components/AppShell";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  return <AppShell demoMode={isUsingMockDb()}>{children}</AppShell>;
}
