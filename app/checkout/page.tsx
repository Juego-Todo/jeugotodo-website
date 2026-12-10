import type { Metadata } from "next";
import { CheckoutPage } from "@/components/commerce/CheckoutPage";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Checkout",
  description: "Choose delivery and payment and complete your Juego Todo order.",
  path: "/checkout",
  noIndex: true,
});

export default function CheckoutRoute() {
  return <CheckoutPage />;
}
