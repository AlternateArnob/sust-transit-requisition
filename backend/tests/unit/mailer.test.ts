import type { Transporter } from "nodemailer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "../../src/config/env.js";
import {
  BREVO_SEND_URL,
  parseMailbox,
  sendOtpEmail,
  setMailTransport,
} from "../../src/services/mailer.js";

afterEach(() => {
  setMailTransport(undefined);
  env.MAIL_DRIVER = "smtp";
  env.BREVO_API_KEY = "";
  vi.unstubAllGlobals();
});

function stubTransport(impl?: () => Promise<unknown>) {
  const sendMail = vi.fn((_message: Record<string, string>) =>
    impl ? impl() : Promise.resolve({ messageId: "x" }),
  );
  setMailTransport({ sendMail } as unknown as Transporter);
  return sendMail;
}

describe("sendOtpEmail", () => {
  it("sends the code to the right address from MAIL_FROM", async () => {
    const sendMail = stubTransport();
    await sendOtpEmail("applicant@student.sust.edu", "123456");

    expect(sendMail).toHaveBeenCalledOnce();
    const message = sendMail.mock.calls[0]?.[0] ?? {};
    expect(message.to).toBe("applicant@student.sust.edu");
    expect(message.from).toBe(env.MAIL_FROM);
    expect(message.subject).toMatch(/verification code/i);
    expect(message.text).toContain("123456");
    expect(message.text).toContain(`${env.OTP_TTL_MINUTES} minutes`);
  });

  it("rejects when the transport fails, so callers can report delivery problems", async () => {
    stubTransport(() => Promise.reject(new Error("SMTP down")));
    await expect(sendOtpEmail("a@sust.edu", "123456")).rejects.toThrow("SMTP down");
  });

  it("does not open a network connection in tests (default JSON transport)", async () => {
    await expect(sendOtpEmail("a@sust.edu", "123456")).resolves.toBeUndefined();
  });

  it("does not print the code to the console outside development", async () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    stubTransport();
    await sendOtpEmail("a@sust.edu", "654321");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("parseMailbox", () => {
  it.each([
    ["SUST Transport <no-reply@sust.edu>", { name: "SUST Transport", email: "no-reply@sust.edu" }],
    [
      '"SUST Transport" <no-reply@sust.edu>',
      { name: "SUST Transport", email: "no-reply@sust.edu" },
    ],
    ["  <no-reply@sust.edu>  ", { email: "no-reply@sust.edu" }],
    ["no-reply@sust.edu", { email: "no-reply@sust.edu" }],
  ])("reads %j", (value, expected) => {
    expect(parseMailbox(value)).toEqual(expected);
  });

  it.each(["", "SUST Transport", "Name <not-an-address>", "Name <>"])("rejects %j", (value) => {
    expect(() => parseMailbox(value)).toThrow(/not a valid sender/);
  });
});

describe("sendOtpEmail with MAIL_DRIVER=brevo", () => {
  function useBrevo(response: Response = new Response('{"messageId":"<1@x>"}', { status: 201 })) {
    env.MAIL_DRIVER = "brevo";
    env.BREVO_API_KEY = "xkeysib-secret";
    const fetchMock = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(response));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("posts the message to Brevo's HTTPS API with the API key header", async () => {
    const fetchMock = useBrevo();
    await sendOtpEmail("applicant@student.sust.edu", "123456");

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(BREVO_SEND_URL);
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>)["api-key"]).toBe("xkeysib-secret");
    const body = JSON.parse(String(init?.body));
    expect(body.sender).toEqual(parseMailbox(env.MAIL_FROM));
    expect(body.to).toEqual([{ email: "applicant@student.sust.edu" }]);
    expect(body.subject).toMatch(/verification code/i);
    expect(body.textContent).toContain("123456");
    expect(body.textContent).toContain(`${env.OTP_TTL_MINUTES} minutes`);
  });

  it("does not use the SMTP transport", async () => {
    useBrevo();
    const sendMail = stubTransport();
    await sendOtpEmail("a@sust.edu", "123456");
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("rejects with the HTTP status when Brevo refuses, without leaking the API key", async () => {
    useBrevo(new Response('{"code":"unauthorized","message":"Key not found"}', { status: 401 }));
    const error = await sendOtpEmail("a@sust.edu", "123456").catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("HTTP 401");
    expect((error as Error).message).not.toContain("xkeysib-secret");
  });

  it("rejects when the network call itself fails", async () => {
    env.MAIL_DRIVER = "brevo";
    env.BREVO_API_KEY = "xkeysib-secret";
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));
    await expect(sendOtpEmail("a@sust.edu", "123456")).rejects.toThrow("fetch failed");
  });
});
