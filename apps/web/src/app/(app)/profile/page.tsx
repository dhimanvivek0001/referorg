import { requireUser } from "@/lib/server/auth";
import { getProfile } from "@/lib/server/ai";
import { PageHeader } from "@/components/PageHeader";
import { ProfileForm } from "./ProfileForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Profile & CV | ReferOrg" };

export default async function ProfilePage() {
  const user = await requireUser("/profile");
  const p = await getProfile(user.id);
  return (
    <>
      <PageHeader eyebrow="Profile" title="Teach ReferOrg who you are.">
        Your CV powers fit scores, CV tailoring and outreach drafts. The better it is, the better they get.
      </PageHeader>
      <div className="max-w-4xl px-8 pb-14 pt-2">
        <ProfileForm initial={{
          headline: p?.headline ?? "", years: p?.yearsExperience?.toString() ?? "", cities: (p?.cities ?? []).join(", "),
          roles: (p?.targetRoles ?? []).join(", "), salaryFloor: p?.salaryFloorInr?.toString() ?? "", cv: p?.cvText ?? "",
        }} />
      </div>
    </>
  );
}
