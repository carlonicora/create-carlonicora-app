import { requireAdministrator } from "@/features/common/components/session/requireAdministrator";
import { generateSpecificMetadata } from "@/utils/metadata";
import { CouponContainer, CouponProvider } from "@carlonicora/nextjs-jsonapi/billing";
import { StripeCouponInterface, StripeCouponService } from "@carlonicora/nextjs-jsonapi/core";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { cache } from "react";

const getCachedCoupon = cache(async (id: string): Promise<StripeCouponInterface | null> => {
  try {
    return await StripeCouponService.getCoupon({ id });
  } catch {
    return null;
  }
});

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const params = await props.params;
  const t = await getTranslations();
  const coupon = await getCachedCoupon(params.id);

  if (!coupon) return await generateSpecificMetadata({ title: t("billing.admin.coupons.title") });

  return await generateSpecificMetadata({
    title: `[${t("billing.admin.coupons.title")}] ${coupon.name}`,
  });
}

export default async function CouponPage(props: { params: Promise<{ locale: string; id: string }> }) {
  const params = await props.params;
  await requireAdministrator(params.locale);

  const coupon = await getCachedCoupon(params.id);
  if (!coupon) notFound();

  return (
    <CouponProvider dehydratedCoupon={coupon.dehydrate()}>
      <CouponContainer />
    </CouponProvider>
  );
}
