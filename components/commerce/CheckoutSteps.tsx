"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const steps = [
  { label: "Cart", href: "/cart" },
  { label: "Checkout", href: "/checkout" },
  { label: "Pay", href: null },
  { label: "Done", href: null },
] as const;

/** Cart → Checkout (delivery, payment, total on one page) → PayMongo → Done. */
export function CheckoutSteps({ current }: { current?: 0 | 1 | 2 | 3 }) {
  const pathname = usePathname();
  const activeIndex =
    current ?? (pathname.startsWith("/checkout/confirmation") ? 3 : pathname.startsWith("/checkout") ? 1 : 0);

  return (
    <ol className="mb-8 mt-5 flex gap-2 overflow-x-auto pb-1 text-[0.6rem] font-black uppercase tracking-[0.14em] [-ms-overflow-style:none] [scrollbar-width:none] sm:text-[0.62rem] [&::-webkit-scrollbar]:hidden">
      {steps.map((step, index) => {
        const completed = index < activeIndex;
        const isCurrent = index === activeIndex;
        const className = `inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 transition sm:px-4 ${
          isCurrent
            ? "bg-red-600 text-white"
            : completed
              ? "border border-red-500/30 bg-red-500/10 text-red-200"
              : "border border-white/10 text-zinc-500"
        }`;
        const content = (
          <>
            {index + 1} ·{completed ? <Check size={11} aria-hidden /> : null} {step.label}
          </>
        );

        return (
          <li className="shrink-0" key={step.label}>
            {step.href && completed ? (
              <Link className={className} href={step.href}>
                {content}
              </Link>
            ) : (
              <span aria-current={isCurrent ? "step" : undefined} className={className}>
                {content}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
