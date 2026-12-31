import { test as base, expect } from "@playwright/test";
import { TestInboxClient, type Inbox } from "@mailtori/sdk";

const API_URL = process.env.TEST_INBOX_API_URL ?? "https://api.mailtori.dev";
const API_KEY = process.env.TEST_INBOX_API_KEY;

if (!API_KEY) {
  throw new Error("Missing TEST_INBOX_API_KEY in environment");
}

// Reusable Playwright fixture that provisions an isolated ephemeral inbox per test
const test = base.extend<{
  mail: TestInboxClient;
  inbox: Inbox;
}>({
  mail: async ({}, use) => {
    const client = new TestInboxClient({
      baseUrl: API_URL,
      apiKey: API_KEY,
    });
    await use(client);
  },
  inbox: async ({ mail }, use) => {
    const created = await mail.createInbox();
    await use(created);
  },
});

test.describe("Email Authentication Flows", () => {
  test("verifies new user signup via 6-digit OTP", async ({
    page,
    mail,
    inbox,
  }) => {
    // 1. Trigger signup in your application using the ephemeral inbox address
    await page.goto("/signup");
    await page.getByLabel("Email").fill(inbox.email);
    await page.getByRole("button", { name: /continue|sign up/i }).click();

    // 2. Long-poll for the email and extract structured semantics (no sleep/retry loops)
    const delivery = await mail.extract(inbox.id, { wait: "15s" });
    const otp = delivery.email.extracted.otp?.code;

    expect(otp).toBeTruthy();

    // 3. Complete verification in the browser
    await page.getByLabel("Verification Code").fill(otp!);
    await page.getByRole("button", { name: /verify/i }).click();

    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("verifies magic link / confirmation CTA click", async ({
    page,
    mail,
    inbox,
  }) => {
    // 1. Request a passwordless magic link or confirmation email
    await page.goto("/magic-login");
    await page.getByLabel("Email").fill(inbox.email);
    await page.getByRole("button", { name: /send magic link/i }).click();

    // 2. Extract the primary CTA button URL (automatically ignores footer Unsubscribe links)
    const delivery = await mail.extract(inbox.id, { wait: "15s" });
    const verifyUrl = delivery.email.extracted.primary_action?.url;

    expect(verifyUrl).toBeTruthy();

    // 3. Navigate directly to the extracted verification URL
    await page.goto(verifyUrl!);

    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("handles sequential MFA codes on the same inbox with `since` cursor", async ({
    page,
    mail,
    inbox,
  }) => {
    // First email (e.g., initial signup verification)
    await page.goto("/signup");
    await page.getByLabel("Email").fill(inbox.email);
    await page.getByRole("button", { name: /sign up/i }).click();

    const firstEmail = await mail.waitForEmail(inbox.id, { timeout: 15_000 });
    expect(firstEmail.email.extracted.otp?.code).toBeTruthy();

    // Trigger a second email (e.g., resend code or step-up MFA)
    await page.getByRole("button", { name: /resend code/i }).click();

    // Pass `since` so we ignore the first email and wait strictly for the new one
    const secondEmail = await mail.waitForEmail(inbox.id, {
      timeout: 15_000,
      since: firstEmail.received_at,
    });

    expect(secondEmail.message_id).not.toBe(firstEmail.message_id);
    expect(secondEmail.email.extracted.otp?.code).toBeTruthy();
  });
});
