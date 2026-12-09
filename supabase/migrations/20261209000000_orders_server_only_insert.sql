-- Orders must be created by the server (service role), which re-prices the cart.
-- Previously any authenticated user could INSERT an order with arbitrary
-- status, payment and totals straight from the browser.

drop policy if exists "orders_insert_own" on public.orders;

revoke insert on public.orders from anon, authenticated;
