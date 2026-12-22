import { getSettings } from "@/server/settings";
export const metadata = { title: "Privacy" };
export const dynamic = "force-dynamic";
const S = ({ t, children }: { t: string; children: React.ReactNode }) => <section><h2 className="mb-2 text-xl font-semibold">{t}</h2><p>{children}</p></section>;
export default async function Page() {
  const c = await getSettings();
  return (
    <div className="mx-auto grid max-w-3xl gap-7 px-4 py-10 sm:px-6">
      <h1 className="text-4xl font-semibold">Privacy</h1>
      <S t="What we keep">Your account details, the profile you write, the files you upload, your applications, messages and interview times. Employers also give us company details and job postings.</S>
      <S t="Who can see your profile">Nobody can find your profile unless you turn on discovery. If you do, employers see your first name, the initial of your surname and your job-related details, but no contact details or files. When you apply, that employer sees your name, your profile and the CV you attach. Your email, phone and salary expectation are shown only if you allow it.</S>
      <S t="When you withdraw">The employer can no longer open your CV or message you.</S>
      <S t="AI">Matching uses published rules and only job-related information. We do not use your photo, age, gender, religion, ethnicity or family status. Your CV is sent to an outside AI provider only if you agree in your profile settings, and you can change your mind at any time. We do not allow your documents to be used to train AI models without separate consent.</S>
      <S t="How long we keep it">Closed applications are deleted after {c.retentionDays} days. If you delete your account, we remove your profile, files, messages and applications straight away. We keep payment records without your name, because accounting rules require it.</S>
      <S t="Your choices">In account settings you can download your data, change notifications or delete your account.{c.supportEmail && ` Questions: ${c.supportEmail}.`}</S>
    </div>
  );
}
