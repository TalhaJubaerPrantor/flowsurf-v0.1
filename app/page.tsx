import { Suspense } from "react";
import { ensureLatestCanvas } from "@/lib/actions/canvas";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import HomeContent from "@/components/HomeContent";

export const dynamic = "force-dynamic";

async function getAuthenticatedRedirect() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const canvas = await ensureLatestCanvas();
  return `/canvas/${canvas.id}`;
}

export default async function Home() {
  const redirectPath = await getAuthenticatedRedirect();

  if (redirectPath) {
    redirect(redirectPath);
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-black text-white">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
        </div>
      }
    >
      <HomeContent />
    </Suspense>
  );
}
