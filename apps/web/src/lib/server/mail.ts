/**
 * Sends email through Resend (resend.com), using its REST API, so no extra package is needed.
 * Without RESEND_API_KEY (local development) nothing is sent: the email is printed in the terminal instead.
 */
export const mailConfigured = () => Boolean(process.env.RESEND_API_KEY);

export async function sendEmail(to: string, subject: string, text: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`\n[email — not sent, no RESEND_API_KEY]\nTo: ${to}\nSubject: ${subject}\n${text}\n`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.MAIL_FROM ?? "ReferOrg <verify@referorg.com>", to: [to], subject, text }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    console.error("[email] Resend error", res.status, await res.text().catch(() => ""));
    throw new Error("Email could not be sent");
  }
}
