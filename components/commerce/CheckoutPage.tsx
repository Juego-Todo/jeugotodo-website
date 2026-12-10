"use client";

import { ArrowRight, Check, Lock, MapPin, Package, Store, Tag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CartItemPhoto } from "@/components/commerce/CartItemPhoto";
import { CheckoutSteps } from "@/components/commerce/CheckoutSteps";
import { FreeShippingBar } from "@/components/commerce/FreeShippingBar";
import { PageNavigation } from "@/components/PageNavigation";
import { AuthGateFallback } from "@/components/auth/AuthGateFallback";
import { getShopProduct } from "@/data/shop";
import { useAuth } from "@/lib/auth/context";
import { getCheckoutAuthHref } from "@/lib/commerce/checkout-auth";
import {
  applyFulfillment,
  isOnlinePaymentMethod,
  needsShippingAddress,
  nonShippingAddress,
  resolveFulfillment,
  type Fulfillment,
} from "@/lib/commerce/checkout-flow";
import { useCommerce } from "@/lib/commerce/context";
import { formatCurrency } from "@/lib/commerce/pricing";
import { checkPromoCode } from "@/lib/commerce/promo-client";
import type { PaymentMethod, ShippingAddress } from "@/lib/commerce/types";

const CHECKOUT_PATH = "/checkout";

const paymentOptions: { method: PaymentMethod; title: string; hint: string; badge?: string }[] = [
  { method: "gcash", title: "GCash", hint: "Pay in the GCash app", badge: "Most used" },
  { method: "maya", title: "Maya", hint: "Pay in the Maya app" },
  { method: "credit_card", title: "Card", hint: "Visa · Mastercard" },
  { method: "qrph", title: "QR Ph", hint: "Scan with any bank app" },
  { method: "bank_transfer", title: "Online Banking", hint: "BPI · UnionBank" },
  { method: "cash_pickup", title: "Cash on Pickup", hint: "Pay at the JT office or event" },
];

const shortMethodLabel: Record<PaymentMethod, string> = {
  gcash: "GCash",
  maya: "Maya",
  credit_card: "Card",
  qrph: "QR Ph",
  bank_transfer: "Online Banking",
  cash_pickup: "Cash on Pickup",
};

export function CheckoutPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { cart, totals: cartTotals, userData, checkoutDraft, setCheckoutDraft, placeOrder } = useCommerce();

  const [method, setMethod] = useState<PaymentMethod>(checkoutDraft.paymentMethod ?? "gcash");
  const [requestedFulfillment, setRequestedFulfillment] = useState<Fulfillment>(checkoutDraft.fulfillment ?? "ship");
  const [promoInput, setPromoInput] = useState(checkoutDraft.promoCode ?? "");
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoChecking, setPromoChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fulfillment = resolveFulfillment(requestedFulfillment, method);
  const totals = useMemo(() => applyFulfillment(cartTotals, fulfillment), [cartTotals, fulfillment]);
  const shipsSomething = needsShippingAddress(totals.physicalItemCount, fulfillment);

  const savedAddress =
    userData.addresses.find((entry) => entry.id === checkoutDraft.addressId) ??
    userData.addresses.find((entry) => entry.isDefault) ??
    userData.addresses[0];
  const addressComplete = Boolean(
    savedAddress?.fullName && savedAddress.phone && savedAddress.line1 && savedAddress.city && savedAddress.province,
  );

  useEffect(() => {
    if (!loading && !user) {
      router.replace(getCheckoutAuthHref(CHECKOUT_PATH));
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!loading && cart.length === 0) {
      router.replace("/cart");
    }
  }, [loading, cart.length, router]);

  function rememberDraft(next: Partial<typeof checkoutDraft>) {
    setCheckoutDraft({ ...checkoutDraft, ...next });
  }

  function chooseMethod(next: PaymentMethod) {
    setMethod(next);
    setError(null);
    rememberDraft({ paymentMethod: next });
  }

  function chooseFulfillment(next: Fulfillment) {
    setRequestedFulfillment(next);
    setError(null);
    // Cash is collected at pickup; switching back to shipping needs an online method.
    if (next === "ship" && method === "cash_pickup") {
      setMethod("gcash");
      rememberDraft({ fulfillment: next, paymentMethod: "gcash" });
      return;
    }
    rememberDraft({ fulfillment: next });
  }

  async function applyPromo() {
    const code = promoInput.trim().toUpperCase();
    if (!code) {
      removePromo();
      return;
    }
    setPromoChecking(true);
    const result = await checkPromoCode(code, {
      accountType: user?.accountType,
      membershipTier: userData.membershipTier,
      userId: user?.id,
    });
    setPromoChecking(false);
    if (!result.ok) {
      setPromoError(result.error);
      return;
    }
    setPromoError(null);
    setPromoInput(result.draft.promoCode ?? code);
    rememberDraft(result.draft);
  }

  function removePromo() {
    setPromoInput("");
    setPromoError(null);
    rememberDraft({ promoCode: undefined, promoDiscountPercent: undefined, promoLabel: undefined });
  }

  async function handlePay() {
    if (submitting) return;
    if (shipsSomething && (!savedAddress || !addressComplete)) {
      setError("Add a shipping address, or choose pick up.");
      return;
    }
    if (isOnlinePaymentMethod(method) && totals.total < 20) {
      setError("Online payments must be at least ₱20. Choose Cash on Pickup, or add another item.");
      return;
    }

    const address: ShippingAddress =
      shipsSomething && savedAddress
        ? savedAddress
        : (nonShippingAddress(
            { fullName: savedAddress?.fullName || user?.fullName, phone: savedAddress?.phone || userData.phone },
            fulfillment,
          ) as ShippingAddress);

    setSubmitting(true);
    setError(null);
    rememberDraft({ paymentMethod: method, fulfillment: requestedFulfillment });

    try {
      if (isOnlinePaymentMethod(method)) {
        const response = await fetch("/api/checkout/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cart,
            address,
            paymentMethod: method,
            promoCode: checkoutDraft.promoCode,
            fulfillment,
          }),
        });
        const payload = (await response.json().catch(() => ({}))) as {
          configured?: boolean;
          checkoutUrl?: string;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(payload.error ?? "Unable to start checkout.");
        }
        if (payload.configured !== false && payload.checkoutUrl) {
          // The cart stays saved until payment is confirmed, so backing out of
          // PayMongo never loses what the buyer picked.
          window.location.assign(payload.checkoutUrl);
          return;
        }
        // configured === false → PayMongo is not set up; fall through to manual verification.
      }

      const order = await placeOrder(method, address, checkoutDraft.promoCode, fulfillment);
      router.push(`/checkout/confirmation/${order.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to place order.");
      setSubmitting(false);
    }
  }

  if (!user) {
    return (
      <AuthGateFallback
        loading={loading}
        loadingLabel="Loading checkout..."
        redirectHref={getCheckoutAuthHref(CHECKOUT_PATH)}
        user={user}
      />
    );
  }

  if (cart.length === 0) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center px-4 pt-24">
        <p className="text-sm font-black uppercase tracking-[0.24em] text-zinc-400">Loading checkout...</p>
      </main>
    );
  }

  const online = isOnlinePaymentMethod(method);
  const payLabel = submitting
    ? online
      ? "Opening PayMongo..."
      : "Placing order..."
    : online
      ? `Pay ${formatCurrency(totals.total)} with ${shortMethodLabel[method]}`
      : "Place order · pay at pickup";

  return (
    <main className="overflow-x-clip px-4 pb-32 pt-24 sm:px-6 sm:pt-28 lg:px-8 lg:pb-10 lg:pt-32">
      <section className="relative mx-auto max-w-7xl py-10 sm:py-14">
        <PageNavigation currentLabel="Checkout" />
        <h1 className="font-display mt-3 text-5xl uppercase text-white sm:text-6xl">Checkout</h1>
        <CheckoutSteps />

        <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8">
          <div className="min-w-0 space-y-5">
            {/* 1 · Delivery */}
            <div className="glass-panel rounded-[1.75rem] p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xs font-black uppercase tracking-[0.2em] text-red-300">1 · Delivery</p>
                {totals.physicalItemCount === 0 ? (
                  <p className="text-xs text-zinc-500">Nothing to ship in this order</p>
                ) : null}
              </div>

              {totals.physicalItemCount === 0 ? (
                <div className="mt-4 flex items-start gap-3 rounded-2xl border border-white/10 bg-black/30 p-4">
                  <Package className="mt-0.5 shrink-0 text-red-300" size={18} aria-hidden />
                  <p className="text-sm leading-6 text-zinc-300">
                    Tickets and digital items are added to your account as soon as payment goes through. No
                    address needed.
                  </p>
                </div>
              ) : (
                <>
                  <div className="mt-4 flex flex-wrap gap-2 text-xs font-black uppercase tracking-[0.16em]">
                    <ChoicePill
                      active={fulfillment === "ship"}
                      icon={<MapPin size={14} aria-hidden />}
                      label="Ship to me"
                      onClick={() => chooseFulfillment("ship")}
                    />
                    <ChoicePill
                      active={fulfillment === "pickup"}
                      icon={<Store size={14} aria-hidden />}
                      label="Pick up at JT office / event"
                      onClick={() => chooseFulfillment("pickup")}
                    />
                  </div>

                  {fulfillment === "pickup" ? (
                    <div className="mt-4 rounded-2xl border border-white/10 bg-black/30 p-4">
                      <p className="font-semibold text-white">Free pickup</p>
                      <p className="mt-1 text-sm leading-6 text-zinc-400">
                        We&apos;ll message you when your order is ready to collect at the Juego Todo office or
                        the next event.
                      </p>
                    </div>
                  ) : savedAddress && addressComplete ? (
                    <div className="mt-4 flex items-start justify-between gap-4 rounded-2xl border border-white/10 bg-black/30 p-4">
                      <div className="min-w-0">
                        <p className="font-semibold text-white">{savedAddress.fullName}</p>
                        <p className="mt-1 text-sm leading-6 text-zinc-400">
                          {[savedAddress.line1, savedAddress.line2].filter(Boolean).join(", ")}
                          <br />
                          {[savedAddress.city, savedAddress.province, savedAddress.postalCode]
                            .filter(Boolean)
                            .join(", ")}{" "}
                          · {savedAddress.phone}
                        </p>
                      </div>
                      <Link
                        className="shrink-0 text-[0.65rem] font-black uppercase tracking-[0.16em] text-red-300 transition hover:text-white"
                        href="/checkout/shipping"
                      >
                        Change
                      </Link>
                    </div>
                  ) : (
                    <Link
                      className="mt-4 flex items-center justify-between gap-4 rounded-2xl border border-dashed border-red-500/40 bg-red-500/5 p-4 transition hover:bg-red-500/10"
                      href="/checkout/shipping"
                    >
                      <span>
                        <span className="block font-semibold text-white">Add a shipping address</span>
                        <span className="mt-1 block text-sm text-zinc-400">Takes a minute — we&apos;ll bring you right back.</span>
                      </span>
                      <ArrowRight className="shrink-0 text-red-300" size={18} aria-hidden />
                    </Link>
                  )}
                </>
              )}
            </div>

            {/* 2 · Payment */}
            <div className="glass-panel rounded-[1.75rem] p-5 sm:p-6">
              <p className="text-xs font-black uppercase tracking-[0.2em] text-red-300">2 · Payment</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Payment method">
                {paymentOptions.map((option) => {
                  const selected = method === option.method;
                  return (
                    <button
                      aria-checked={selected}
                      className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                        selected
                          ? "border-red-500/60 bg-red-500/10"
                          : "border-white/10 bg-black/30 hover:border-white/25"
                      }`}
                      key={option.method}
                      onClick={() => chooseMethod(option.method)}
                      role="radio"
                      type="button"
                    >
                      <span
                        className={`mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          selected ? "border-red-500 bg-red-500" : "border-white/30"
                        }`}
                        aria-hidden
                      >
                        {selected ? <span className="h-1.5 w-1.5 rounded-full bg-white" /> : null}
                      </span>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-2xl uppercase leading-none text-white">{option.title}</span>
                          {option.badge ? (
                            <span className="rounded-full bg-emerald-400/10 px-2 py-0.5 text-[0.55rem] font-black uppercase tracking-[0.14em] text-emerald-300">
                              {option.badge}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-1.5 block text-sm text-zinc-400">{option.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-4 text-xs leading-5 text-zinc-500">
                {online
                  ? "You'll finish on PayMongo's secure page. If something goes wrong there you can switch method without starting over, and your cart stays saved until payment goes through."
                  : "Your order is reserved and the JT team confirms it when you pay at pickup."}
              </p>
            </div>

            {/* Promo */}
            <div className="glass-panel rounded-[1.75rem] p-5 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <label
                  className="flex shrink-0 items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-zinc-400"
                  htmlFor="checkout-promo"
                >
                  <Tag size={14} aria-hidden />
                  Promo code
                </label>
                <div className="flex flex-1 gap-2">
                  <input
                    className="min-w-0 flex-1 rounded-full border border-white/10 bg-black/50 px-4 py-2.5 text-sm uppercase text-white outline-none ring-red-500/40 transition placeholder:normal-case placeholder:text-zinc-600 focus:ring-4"
                    id="checkout-promo"
                    onChange={(event) => setPromoInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void applyPromo();
                    }}
                    placeholder="Enter code"
                    value={promoInput}
                  />
                  <span className="text-xs font-black uppercase tracking-[0.16em]">
                    {totals.promoCode && totals.promoCode === promoInput.trim().toUpperCase() ? (
                      <button
                        className="h-full rounded-full border border-white/15 px-5 uppercase text-zinc-300 transition hover:text-white"
                        onClick={removePromo}
                        type="button"
                      >
                        Remove
                      </button>
                    ) : (
                      <button
                        className="h-full rounded-full border border-white/15 px-5 uppercase text-white transition hover:border-red-500/40 hover:bg-white/5"
                        disabled={promoChecking}
                        onClick={() => void applyPromo()}
                        type="button"
                      >
                        {promoChecking ? "Checking…" : "Apply"}
                      </button>
                    )}
                  </span>
                </div>
              </div>
              {promoError ? <p className="mt-2 text-xs text-red-300">{promoError}</p> : null}
              {totals.promoLabel ? (
                <p className="mt-2 text-xs text-emerald-300">
                  {totals.promoLabel} · −{formatCurrency(totals.promoDiscount)}
                </p>
              ) : null}
            </div>
          </div>

          {/* Summary */}
          <div className="min-w-0 lg:sticky lg:top-28 lg:self-start">
            <div className="glass-panel rounded-[1.75rem] p-5 sm:p-6">
              <p className="text-xs font-black uppercase tracking-[0.24em] text-red-300">Order Summary</p>
              <ul className="mt-4 space-y-3">
                {totals.items.map((item) => {
                  const product = getShopProduct(item.productSlug);
                  const entry = cart.find((cartItem) => cartItem.productSlug === item.productSlug);
                  return (
                    <li className="flex items-center gap-3" key={`${item.productSlug}-${item.name}`}>
                      {product ? (
                        <CartItemPhoto
                          className="h-14 w-14"
                          product={product}
                          sizes="56px"
                          variantSelections={entry?.variantSelections}
                        />
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-white">{item.name}</p>
                        <p className="text-xs text-zinc-500">Qty {item.quantity}</p>
                      </div>
                      <p className="text-sm font-semibold text-white">{formatCurrency(item.lineTotal)}</p>
                    </li>
                  );
                })}
              </ul>

              <dl className="mt-5 space-y-2.5 border-t border-white/10 pt-5 text-sm">
                <Row label="Subtotal" value={formatCurrency(totals.subtotal)} />
                {totals.promoDiscount > 0 ? (
                  <Row accent label="Promo discount" value={`−${formatCurrency(totals.promoDiscount)}`} />
                ) : null}
                {totals.physicalItemCount > 0 ? (
                  <Row
                    label={fulfillment === "pickup" ? "Pickup" : "Shipping"}
                    value={totals.shipping === 0 ? "Free" : formatCurrency(totals.shipping)}
                  />
                ) : null}
                <Row label="VAT (12%)" value={formatCurrency(totals.tax)} />
              </dl>

              {fulfillment === "ship" ? (
                <div className="mt-4">
                  <FreeShippingBar compact totals={totals} />
                </div>
              ) : null}

              <div className="mt-5 flex items-end justify-between gap-4 border-t border-white/10 pt-5">
                <span className="text-xs font-black uppercase tracking-[0.2em] text-zinc-400">Total</span>
                <span className="font-display text-5xl leading-none text-white">{formatCurrency(totals.total)}</span>
              </div>

              {error ? (
                <p className="mt-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                  {error}
                </p>
              ) : null}

              <div className="mt-5 hidden text-sm font-black uppercase tracking-[0.16em] lg:block">
                <PayButton disabled={submitting} label={payLabel} onClick={handlePay} />
              </div>
              <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-zinc-500">
                <Lock size={12} aria-hidden />
                {online ? "Secured by PayMongo" : "Confirmed by the JT team at pickup"}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Phone: total and pay button stay on screen. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-black/90 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3 backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="shrink-0">
            <p className="text-[0.6rem] font-black uppercase tracking-[0.18em] text-zinc-500">Total</p>
            <p className="font-display text-3xl leading-none text-white">{formatCurrency(totals.total)}</p>
          </div>
          <div className="min-w-0 flex-1 text-xs font-black uppercase tracking-[0.14em]">
            <PayButton
              compact
              disabled={submitting}
              label={submitting ? payLabel : online ? `Pay with ${shortMethodLabel[method]}` : "Place order"}
              onClick={handlePay}
            />
          </div>
        </div>
      </div>
    </main>
  );
}

function ChoicePill({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={active}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 uppercase transition ${
        active ? "bg-red-600 text-white" : "border border-white/15 text-zinc-300 hover:border-white/30 hover:text-white"
      }`}
      onClick={onClick}
      type="button"
    >
      {active ? <Check size={14} aria-hidden /> : icon}
      {label}
    </button>
  );
}

function PayButton({
  label,
  onClick,
  disabled,
  compact,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  compact?: boolean;
}) {
  return (
    <button
      className={`group inline-flex w-full items-center justify-center rounded-full bg-[#FF1010] px-5 uppercase text-white shadow-[0_0_28px_rgba(255,16,16,0.25)] transition hover:bg-[#ff2828] disabled:cursor-wait disabled:opacity-70 ${
        compact ? "min-h-12" : "min-h-14"
      }`}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <span className="truncate">{label}</span>
      {disabled ? null : <ArrowRight className="ml-2 shrink-0 transition group-hover:translate-x-1" size={16} aria-hidden />}
    </button>
  );
}

function Row({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-zinc-400">{label}</dt>
      <dd className={`font-semibold ${accent ? "text-emerald-300" : "text-white"}`}>{value}</dd>
    </div>
  );
}
