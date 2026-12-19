import { Suspense } from "react";
import { EnterpriseSidebar } from "@/components/EnterpriseSidebar";
import { OfflineBanner } from "@/components/AppChrome";

export default function EnterprisesLayout({ children }: LayoutProps<"/enterprises">) {
  return (
    <div className="flex h-dvh w-full flex-col">
      <OfflineBanner />
      <div className="flex min-h-0 w-full flex-1">
        <Suspense fallback={<aside className="hidden md:block md:w-80 md:border-r md:border-line" />}>
          <EnterpriseSidebar />
        </Suspense>
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </div>
  );
}
