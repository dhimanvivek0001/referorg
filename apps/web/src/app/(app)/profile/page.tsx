import { requireUser } from "@/lib/server/auth";
import { getProfile } from "@/lib/server/ai";
import { PageHeader } from "@/components/PageHeader";
import { ProfileForm } from "./ProfileForm";
import { PoolAndIntros } from "./PoolAndIntros";
import { YourData } from "./YourData";
import { myIntroRequests } from "@referorg/db";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Profile & CV | ReferOrg" };

export default async function ProfilePage() {
  const user = await requireUser("/profile");
  const [p, intros] = await Promise.all([getProfile(user.id), myIntroRequests(getDb(), user.id)]);
  return (
    <>
      <PageHeader eyebrow="Profile" title="Teach ReferOrg who you are.">
        Your CV powers fit scores, CV tailoring and outreach drafts. The better it is, the better they get.
      </PageHeader>
      <div className="flex max-w-4xl flex-col gap-8 px-8 pb-14 pt-2">
        <ProfileForm initial={{
          headline: p?.headline ?? "", years: p?.yearsExperience?.toString() ?? "", cities: (p?.cities ?? []).join(", "),
          roles: (p?.targetRoles ?? []).join(", "), salaryFloor: p?.salaryFloorInr?.toString() ?? "", cv: p?.cvText ?? "",
        }} />
        <PoolAndIntros open={p?.openToPool ?? false} intros={intros.map((i) => ({ ...i, createdAt: i.createdAt.toISOString() }))} />
        <YourData />
      </div>
    </>
  );
}
