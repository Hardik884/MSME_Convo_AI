import { Suspense } from "react";
import { EnterpriseSidebar } from "@/components/EnterpriseSidebar";
import { OfflineBanner } from "@/components/AppChrome";
import { TeamProvider } from "@/components/Team";

// Pages here wait for the signed-in team to load in the browser, so they cannot appear instantly.
export const instant = false;

export default function EnterprisesLayout({ children }: LayoutProps<"/enterprises">) {
  return (
    <div className="flex h-dvh w-full flex-col">
      <OfflineBanner />
      <TeamProvider>
        <div className="flex min-h-0 w-full flex-1">
          <Suspense fallback={<aside className="hidden md:block md:w-80 md:border-r md:border-line" />}>
            <EnterpriseSidebar />
          </Suspense>
          <div className="flex min-w-0 flex-1 flex-col">{children}</div>
        </div>
      </TeamProvider>
    </div>
  );
}
