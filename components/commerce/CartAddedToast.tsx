"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Check, Truck, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CartItemPhoto } from "@/components/commerce/CartItemPhoto";
import { getShopProduct } from "@/data/shop";
import { useAuth } from "@/lib/auth/context";
import { useCommerce } from "@/lib/commerce/context";
import { getCheckoutAuthHref } from "@/lib/commerce/checkout-auth";
import { shouldHideFloatingCartChrome } from "@/lib/commerce/floating-cart-visibility";
import { formatCurrency, FREE_SHIPPING_THRESHOLD } from "@/lib/commerce/pricing";

const TOAST_MS = 5000;

export function CartAddedToast() {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const { lastAddedSlug, lastAddedQuantity, cartAddedSignal, cartCount, totals, closeCartDrawer } = useCommerce();
  const [dismissedSignal, setDismissedSignal] = useState(0);
  const product = lastAddedSlug ? getShopProduct(lastAddedSlug) : null;
  const chromeHidden = shouldHideFloatingCartChrome(pathname);
  const eligibleSubtotal = totals.subtotal - totals.promoDiscount;
  const shippingRemaining = Math.max(0, FREE_SHIPPING_THRESHOLD - eligibleSubtotal);
  const shippingProgress = Math.min(100, (eligibleSubtotal / FREE_SHIPPING_THRESHOLD) * 100);
  const visible =
    cartAddedSignal > 0 &&
    cartAddedSignal !== dismissedSignal &&
    Boolean(product) &&
    !chromeHidden;

  useEffect(() => {
    if (!visible) {
      return;
    }

    const timer = window.setTimeout(() => setDismissedSignal(cartAddedSignal), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [cartAddedSignal, visible]);

  function dismiss() {
    setDismissedSignal(cartAddedSignal);
  }

  function goCheckout() {
    dismiss();
    closeCartDrawer();
    if (!user) {
      router.push(getCheckoutAuthHref("/checkout/shipping"));
      return;
    }
    router.push("/checkout/shipping");
  }

  return (
    <AnimatePresence>
      {visible && product ? (
        <motion.div
          animate={{ opacity: 1, y: 0, scale: 1 }}
          aria-live="polite"
          className="pointer-events-none fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[56] sm:inset-x-auto sm:right-4 sm:w-[min(100vw-2rem,22rem)] lg:bottom-[calc(var(--site-footer-h,0px)+1rem)]"
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          role="status"
          transition={{ type: "spring", damping: 26, stiffness: 320 }}
        >
          {/* Sits exactly over the floating cart bar while visible, so the two never stack. */}
          <div className="pointer-events-auto overflow-hidden rounded-2xl border border-white/10 bg-[#0a0a0a] shadow-[0_24px_70px_rgba(0,0,0,0.7)]">
            <div className="flex items-center gap-3 p-4 pb-3">
              <div className="relative shrink-0">
                <CartItemPhoto className="h-14 w-14" product={product} sizes="56px" />
                <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-black ring-2 ring-[#0a0a0a]">
                  <Check aria-hidden size={11} strokeWidth={3} />
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[0.6rem] font-black uppercase tracking-[0.2em] text-emerald-300">Added to cart</p>
                <p className="mt-0.5 truncate text-sm font-semibold text-white">{product.name}</p>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Qty {lastAddedQuantity} · {formatCurrency(product.priceAmount * lastAddedQuantity)}
                </p>
              </div>
              <button
                aria-label="Keep shopping"
                className="-mr-1 -mt-1 self-start rounded-full p-1.5 text-zinc-500 transition hover:bg-white/5 hover:text-white"
                onClick={dismiss}
                type="button"
              >
                <X aria-hidden size={15} />
              </button>
            </div>

            {shippingRemaining > 0 && totals.physicalItemCount > 0 ? (
              <div className="px-4 pb-3">
                <div className="flex items-center justify-between gap-2 text-[0.65rem] font-semibold uppercase tracking-[0.1em]">
                  <span className="flex items-center gap-1.5 text-zinc-400">
                    <Truck aria-hidden size={13} className="text-[#FF1010]" />
                    Free shipping
                  </span>
                  <span className="text-zinc-300">{formatCurrency(shippingRemaining)} to go</span>
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-[#FF1010]" style={{ width: `${shippingProgress}%` }} />
                </div>
              </div>
            ) : null}

            {/* Site-wide, buttons inherit their font from the parent, so size and weight are set on this row. */}
            <div className="flex items-center gap-2 border-t border-white/10 p-3 text-xs font-black">
              <Link
                className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-white/15 text-xs font-black uppercase tracking-[0.12em] text-white transition hover:border-white/35"
                href="/cart"
                onClick={dismiss}
              >
                View cart ({cartCount})
              </Link>
              <button
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#FF1010] text-xs font-black uppercase tracking-[0.12em] text-white transition hover:bg-[#ff2828]"
                onClick={goCheckout}
                type="button"
              >
                Checkout
                <ArrowRight size={13} aria-hidden />
              </button>
            </div>

            <motion.div
              animate={{ scaleX: 0 }}
              className="h-0.5 origin-left bg-[#FF1010]/80"
              initial={{ scaleX: 1 }}
              transition={{ duration: TOAST_MS / 1000, ease: "linear" }}
            />
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
