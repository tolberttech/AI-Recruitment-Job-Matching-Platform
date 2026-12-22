import Link from "next/link";
import { Button } from "@/components/ui/button";
export default function NotFound() { return <main id="main" className="mx-auto max-w-md px-4 py-24"><h1 className="text-3xl font-semibold">We could not find that page</h1><p className="my-4 text-muted-foreground">It may have been removed, or you may not have access to it.</p><Button asChild><Link href="/">Go to the home page</Link></Button></main>; }
