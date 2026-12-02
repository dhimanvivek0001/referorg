import { LegalPage } from "@/components/LegalPage";

export const metadata = { title: "Privacy Policy | ReferOrg", description: "What ReferOrg collects, why, who sees it, and your rights under India's DPDP Act." };

// Fill these in before launch (and update the same lines in /terms).
const ENTITY = "[Your registered company name]";
const ADDRESS = "[Registered office address, Pune, Maharashtra]";
const GRIEVANCE_OFFICER = "[Name of Grievance Officer]";

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="December 2026">
      <p className="draft">Draft for legal review. Not final until checked by a lawyer.</p>
      <p>
        ReferOrg (&ldquo;we&rdquo;) is operated by {ENTITY}, {ADDRESS}. This policy explains what personal data we collect, why,
        who sees it, and your rights under India&apos;s Digital Personal Data Protection Act, 2023 (&ldquo;DPDP Act&rdquo;).
      </p>

      <h2>The short version</h2>
      <ul>
        <li>We use your data to help you get hired: matching jobs, finding the right people to contact, referrals and feedback.</li>
        <li>We never sell your data.</li>
        <li>Nothing is sent or applied for on your behalf without your approval.</li>
        <li>Employers only see you if you apply, get referred, or accept an intro. The near-miss pool hides your name and email until you say yes.</li>
        <li>You can download your data or delete your account at any time from Profile → Your data.</li>
      </ul>

      <h2>What we collect</h2>
      <h3>From you</h3>
      <ul>
        <li>Account: name, email, and your login method (email link, Google or LinkedIn).</li>
        <li>Profile: headline, experience, cities, target roles, salary floor and the CV text you paste.</li>
        <li>Activity: applications you track, agents you set up, messages you draft, referral requests, and intro answers.</li>
        <li>If you refer people: your work email (only to verify it) and job title.</li>
        <li>If you hire: your work email, job title and the reasons you send candidates.</li>
      </ul>
      <h3>Automatically</h3>
      <ul>
        <li>Basic technical data needed to run the service securely: login session, IP address, browser type and error logs.</li>
      </ul>
      <h3>From public sources</h3>
      <ul>
        <li>Public job listings from company career pages.</li>
        <li>Professional information about people at companies (name, title, team), shown on company maps to help candidates find the right contact. Anyone can ask to be hidden (see below).</li>
      </ul>

      <h2>Why we use it</h2>
      <ul>
        <li>To provide the service you asked for: fit scores, CV tailoring, outreach drafts, apply agents, the tracker, referrals and the rejection decoder.</li>
        <li>To process payments and refunds, and pay referrers.</li>
        <li>To keep the platform safe: verifying referrers and employers, preventing fraud and abuse.</li>
        <li>To send messages about your account (codes, refunds, replies). We don&apos;t send marketing without your consent.</li>
        <li>To meet legal obligations (tax, accounting, responding to lawful requests).</li>
      </ul>
      <p>We process your data on the basis of your consent, which you give when you create an account and use each feature, and you can withdraw it at any time.</p>

      <h2>AI features</h2>
      <p>
        Fit scores, CV tailoring, outreach drafts and the rejection decoder send the relevant text (your CV, the job description, the email you paste)
        to our AI provider, Anthropic, to generate a result. It is used only to produce that result. AI output can be wrong: always check it before sending anything.
        Rejection reasons marked &ldquo;AI estimate&rdquo; are guesses; ones marked &ldquo;From the employer&rdquo; came from the employer.
      </p>

      <h2>Who sees your data</h2>
      <ul>
        <li><b>Employers</b> see your name, headline, experience and fit score only for jobs you applied to or were referred for.</li>
        <li><b>Referrers</b> see your name, the job and your note when you send them a request.</li>
        <li><b>Near-miss pool</b> (off by default): employers see your headline, experience, cities and target roles, never your name or email, until you accept their intro.</li>
        <li><b>Service providers</b> who process data for us under contract: Supabase (database and login), Vercel (hosting), Anthropic (AI), Razorpay (payments), Resend (email). They may only use it to provide their service to us.</li>
        <li><b>Authorities</b>, when the law requires it.</li>
      </ul>
      <p>Some providers may process data outside India. We only use providers with appropriate safeguards and as permitted by law.</p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Your account data, while your account is open.</li>
        <li>When you delete your account, we erase your personal data straight away, except payment and referral records, which we keep without your name for as long as tax and accounting law requires (generally up to 8 years).</li>
        <li>Unused verification codes expire after 15 minutes; security logs are kept for a limited period.</li>
      </ul>

      <h2>Your rights</h2>
      <ul>
        <li><b>Access and portability:</b> Profile → Your data → Download my data.</li>
        <li><b>Correction:</b> edit your profile any time, or ask us.</li>
        <li><b>Erasure:</b> Profile → Your data → Delete my account.</li>
        <li><b>Withdraw consent:</b> turn features off (e.g. the near-miss pool) or delete your account.</li>
        <li><b>Grievance redressal and nominating someone</b> to act for you, as the DPDP Act allows.</li>
        <li><b>Hide yourself from company maps</b> even if you don&apos;t use ReferOrg: email privacy@referorg.com.</li>
      </ul>

      <h2>Security</h2>
      <p>
        We use encrypted connections, access controls and verified logins. Payment card and UPI details are handled by Razorpay; we never see or store them.
        If a data breach affects you, we will tell you and the Data Protection Board as the law requires.
      </p>

      <h2>Children</h2>
      <p>ReferOrg is for people aged 18 and over. We don&apos;t knowingly collect data from children.</p>

      <h2>Grievance Officer</h2>
      <p>
        {GRIEVANCE_OFFICER}, Grievance Officer, {ENTITY}, {ADDRESS}. Email: <a href="mailto:grievance@referorg.com">grievance@referorg.com</a>.
        We acknowledge complaints within 24 hours and aim to resolve them within 15 days. If you&apos;re not satisfied, you may complain to the Data Protection Board of India.
      </p>

      <h2>Changes</h2>
      <p>If we change this policy in a meaningful way, we&apos;ll tell you in the app or by email before the change takes effect.</p>
      <p>Questions: <a href="mailto:privacy@referorg.com">privacy@referorg.com</a></p>
    </LegalPage>
  );
}
