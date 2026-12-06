"use client";

import { Link, useRouter } from "@/i18n/navigation";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Form,
  GdprConsentSection,
} from "@carlonicora/nextjs-jsonapi/components";
import { AuthService, PendingRegistrationInterface } from "@carlonicora/nextjs-jsonapi/core";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

type LoadState = "loading" | "ready" | "expired" | "error";

// Referral cookie utility
const REFERRAL_COOKIE_NAME = "referral_code";

function clearReferralCode(): void {
  if (typeof document === "undefined") return;
  document.cookie = `${REFERRAL_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax`;
}

export default function ConsentPage() {
  const t = useTranslations();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pendingId = searchParams.get("pending");

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pending, setPending] = useState<PendingRegistrationInterface | null>(null);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const inviteCompletionStarted = useRef(false);

  useEffect(() => {
    if (!pendingId) return;

    const load = async () => {
      try {
        const registration = await AuthService.findPendingRegistration({ pendingId });
        setPending(registration);
        setLoadState("ready");
      } catch (e) {
        setLoadState((e as { status?: number }).status === 404 ? "expired" : "error");
      }
    };

    load();
  }, [pendingId]);

  // A usable waitlist invite already carries the consent: complete the sign-up
  // without showing the form. The ref guards against a double call.
  useEffect(() => {
    if (!pendingId || !pending?.hasInvite || pending.emailInUse) return;
    if (inviteCompletionStarted.current) return;
    inviteCompletionStarted.current = true;

    const complete = async () => {
      try {
        const result = await AuthService.completeOAuthRegistration({ pendingId });
        clearReferralCode();
        router.push(`/auth?code=${result.code}`);
      } catch {
        setLoadState("error");
      }
    };

    complete();
  }, [pendingId, pending, router]);

  const formSchema = z.object({
    termsAccepted: z.literal(true, {
      message: t("auth.gdpr.terms_required"),
    }),
    marketingConsent: z.boolean().optional(),
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      termsAccepted: false as unknown as true,
      marketingConsent: false,
    },
  });

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    if (!pendingId) {
      setError("Missing pending registration ID");
      return;
    }

    setSubmitting(true);
    try {
      const result = await AuthService.completeOAuthRegistration({
        pendingId,
        termsAcceptedAt: new Date().toISOString(),
        marketingConsent: values.marketingConsent ?? false,
        marketingConsentAt: values.marketingConsent ? new Date().toISOString() : null,
      });

      // Clear referral cookie after successful OAuth registration
      clearReferralCode();

      router.push(`/auth?code=${result.code}`);
    } catch (e) {
      // callApi throws "<status>:<message>" and sets error.status; show only the message.
      const status = (e as { status?: number }).status;
      const message = e instanceof Error ? e.message : "Failed to complete registration";
      setError(status !== undefined && message.startsWith(`${status}:`) ? message.slice(`${status}:`.length) : message);
      setSubmitting(false);
    }
  };

  if (!pendingId) {
    return (
      <Card className="mx-auto w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-destructive">{t("common.errors.error")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p>{t("oauth.errors.invalid_request.description")}</p>
        </CardContent>
      </Card>
    );
  }

  if (loadState === "loading") return null;

  if (loadState === "error") {
    return (
      <Card className="mx-auto w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-destructive">{t("common.errors.error")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p>{t("oauth.errors.invalid_request.description")}</p>
        </CardContent>
      </Card>
    );
  }

  if (loadState === "expired" || pending?.emailInUse) {
    return (
      <Card className="mx-auto w-full max-w-md">
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm">
            {loadState === "expired" ? t("auth.gdpr.consent_expired") : t("auth.gdpr.email_in_use")}
          </p>
          <Button nativeButton={false} render={<Link href="/login" />}>
            {t("auth.buttons.login")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (pending?.hasInvite) return null;

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-primary flex flex-col items-center pb-4 text-2xl">
          <Image src="/logo.webp" alt="Logo" width={80} height={80} priority />
          {t("auth.gdpr.consent_page_title")}
        </CardTitle>
        <CardDescription className="text-center">{t("auth.gdpr.consent_page_description")}</CardDescription>
        {pending && (
          <CardDescription className="text-center">
            {t("auth.gdpr.signed_in_as", { name: pending.name, email: pending.email })}
          </CardDescription>
        )}
      </CardHeader>
      <CardContent>
        {error && (
          <div className="bg-destructive/10 text-destructive mb-4 rounded-md p-3">
            <p className="text-sm">{error}</p>
          </div>
        )}

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <GdprConsentSection form={form} testId="form-oauth-consent" />
            <Button type="submit" className="mt-4 w-full" disabled={submitting}>
              {submitting ? t("ui.buttons.processing") : t("auth.gdpr.complete_registration")}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
