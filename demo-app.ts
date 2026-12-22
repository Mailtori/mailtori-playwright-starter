import { randomInt, randomUUID } from "node:crypto";
import { resolveMx } from "node:dns/promises";
import nodemailer from "nodemailer";
import Bun from "bun";

const PORT = Number(process.env.PORT ?? 4000);
const BASE_URL = process.env.APP_BASE_URL ?? `http://127.0.0.1:${PORT}`;

const pendingOtps = new Map<string, string>();
const magicTokens = new Map<string, string>();

async function sendEmail(
  to: string,
  subject: string,
  html: string,
  text: string,
) {
  const domain = to.split("@")[1]!;
  const mx = (await resolveMx(domain)).sort(
    (a, b) => a.priority - b.priority,
  )[0]!;

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? mx.exchange,
    port: Number(process.env.SMTP_PORT ?? 2525),
    secure: false,
    tls: { rejectUnauthorized: false },
  });

  await transporter.sendMail({
    from: "Mailtori Demo <demo@mailtori.dev>",
    to,
    subject,
    text,
    html,
  });
}

Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);

    if (req.method === "GET" && url.pathname === "/") {
      return new Response("OK", { status: 200 });
    }

    if (req.method === "GET" && url.pathname === "/signup") {
      return new Response(
        `<form method="POST" action="/signup">
          <label for="email">Email</label>
          <input id="email" name="email" type="email" required />
          <button type="submit">Sign Up</button>
        </form>`,
        { headers: { "Content-Type": "text/html" } },
      );
    }

    if (req.method === "POST" && url.pathname === "/signup") {
      const form = await req.formData();
      const email = String(form.get("email") ?? "").trim();
      const code = String(randomInt(100_000, 999_999));
      pendingOtps.set(email, code);

      await sendEmail(
        email,
        `Your verification code is ${code}`,
        `<p>Your verification code is <b>${code}</b></p>`,
        `Your verification code is ${code}`,
      );

      return new Response(
        `<form method="POST" action="/verify">
          <input type="hidden" name="email" value="${email}" />
          <label for="otp">Verification Code</label>
          <input id="otp" name="otp" required />
          <button type="submit">Verify</button>
        </form>
        <form method="POST" action="/resend">
          <input type="hidden" name="email" value="${email}" />
          <button type="submit">Resend Code</button>
        </form>`,
        { headers: { "Content-Type": "text/html" } },
      );
    }

    if (req.method === "POST" && url.pathname === "/resend") {
      const form = await req.formData();
      const email = String(form.get("email") ?? "").trim();
      const code = String(randomInt(100_000, 999_999));
      pendingOtps.set(email, code);

      await sendEmail(
        email,
        `Your new verification code is ${code}`,
        `<p>Your new verification code is <b>${code}</b></p>`,
        `Your new verification code is ${code}`,
      );

      return new Response(`<p>Code resent</p>`, {
        headers: { "Content-Type": "text/html" },
      });
    }

    if (req.method === "POST" && url.pathname === "/verify") {
      const form = await req.formData();
      const email = String(form.get("email") ?? "").trim();
      const otp = String(form.get("otp") ?? "").trim();

      if (pendingOtps.get(email) === otp) {
        pendingOtps.delete(email);
        return Response.redirect(`${BASE_URL}/dashboard`, 303);
      }
      return new Response("Invalid OTP", { status: 400 });
    }

    if (req.method === "GET" && url.pathname === "/magic-login") {
      return new Response(
        `<form method="POST" action="/magic-login">
          <label for="email">Email</label>
          <input id="email" name="email" type="email" required />
          <button type="submit">Send Magic Link</button>
        </form>`,
        { headers: { "Content-Type": "text/html" } },
      );
    }

    if (req.method === "POST" && url.pathname === "/magic-login") {
      const form = await req.formData();
      const email = String(form.get("email") ?? "").trim();
      const token = randomUUID();
      magicTokens.set(token, email);

      const verifyUrl = `${BASE_URL}/magic-verify?token=${token}`;

      await sendEmail(
        email,
        "Sign in to Mailtori Demo",
        `<p><a href="${verifyUrl}">Sign in now</a></p>`,
        `Sign in: ${verifyUrl}`,
      );

      return new Response("<p>Magic link sent</p>", {
        headers: { "Content-Type": "text/html" },
      });
    }

    if (req.method === "GET" && url.pathname === "/magic-verify") {
      const token = url.searchParams.get("token") ?? "";
      if (magicTokens.has(token)) {
        magicTokens.delete(token);
        return Response.redirect(`${BASE_URL}/dashboard`, 303);
      }
      return new Response("Invalid token", { status: 400 });
    }

    if (req.method === "GET" && url.pathname === "/dashboard") {
      return new Response("<h1>Welcome to Dashboard</h1>", {
        headers: { "Content-Type": "text/html" },
      });
    }

    return new Response("Not Found", { status: 404 });
  },
});

console.log(`Demo app listening on ${BASE_URL}`);
