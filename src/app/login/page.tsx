import type { Metadata } from "next";

import LoginForm from "@/components/login-form";

export const metadata: Metadata = { title: "Masuk" };

/** Only allow same-origin, absolute paths to avoid an open redirect via ?next=. */
function safeNext(value: string | undefined): string {
  if (!value) return "/dashboard";
  if (!value.startsWith("/") || value.startsWith("//")) return "/dashboard";
  return value;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  return <LoginForm next={safeNext(params.next)} />;
}