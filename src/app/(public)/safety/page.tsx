import Link from "next/link";
import { FEE_WARNING } from "@/components/kit";
export const metadata = { title: "Stay safe" };
const S = ({ t, children }: { t: string; children: React.ReactNode }) => <section><h2 className="mb-2 text-xl font-semibold">{t}</h2>{children}</section>;
export default function Page() {
  return (
    <div className="mx-auto grid max-w-3xl gap-8 px-4 py-10 sm:px-6">
      <div><h1 className="text-4xl font-semibold">Stay safe while you look for work</h1><p className="mt-4 rounded-lg bg-sun-soft p-4 font-medium text-sun-ink">{FEE_WARNING}</p></div>
      <S t="Signs of a fake job"><ul className="list-disc space-y-1.5 pl-5"><li>You are asked to pay for registration, training, a uniform, a medical or a visa.</li><li>You are asked for a mobile money PIN, bank card or account details before you have a signed contract.</li><li>The pay is far above similar jobs, or the job is &quot;guaranteed&quot;.</li><li>The recruiter only uses a personal messaging account and avoids questions about the company.</li><li>You are pushed to decide today.</li></ul></S>
      <S t="What we check"><ul className="list-disc space-y-1.5 pl-5"><li>Jobs from employers we have not verified wait for a person to review them.</li><li>Every posting is screened for fee requests, copied text and other warning signs, including after it is edited.</li><li>The verified badge means we checked the company&apos;s registration details. It is not a guarantee, so keep asking questions.</li></ul></S>
      <S t="If something looks wrong"><p>Use &quot;Report this job&quot; on the job page. Reports go to our moderators, and a job reported by several people is taken down while we look into it. If you have already sent money, contact your mobile money provider or bank straight away, and then the police. You can also <Link href="/support" className="link">write to us</Link>.</p></S>
    </div>
  );
}
