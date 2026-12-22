"use client";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main id="main" className="mx-auto max-w-md px-4 py-24"><h1 className="text-3xl font-semibold">Something went wrong</h1><p className="my-4 text-muted-foreground">This page could not load. Try again, and contact support if it keeps happening{error.digest && ` (reference ${error.digest})`}.</p><Button onClick={reset}>Try again</Button></main>;
}
