'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase, supabaseConfigError } from '@/lib/supabase';
import { CartItem, Category, DeliveryArea, MenuItem } from '@/lib/types';

const WHATSAPP_NUMBER =
  process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '923414912125';

export default function HomePage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [areas, setAreas] = useState<DeliveryArea[]>([]);
  const [loading, setLoading] = useState(supabase !== null);

  // 'all' = 24-48h Pre-Order + 1-Hr items | 'instant' = Only 1-Hour Available
  const [menuMode, setMenuMode] = useState<'all' | 'instant'>('all');

  // null = Horizontal Home View | categoryId = Continuous Vertical Menu scrolled to that category
  const [verticalCategoryId, setVerticalCategoryId] = useState<string | null>(
    null
  );
  const categoryRefs = useRef<Record<string, HTMLElement | null>>({});

  // Cart & Checkout state
  const [cart, setCart] = useState<Record<string, CartItem>>({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedAreaId, setSelectedAreaId] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;

    async function loadStoreData() {
      setLoading(true);
      const [catRes, itemRes, areaRes] = await Promise.all([
        client
          .from('categories')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        client
          .from('menu_items')
          .select('*')
          .eq('is_available', true)
          .order('created_at', { ascending: false }),
        client
          .from('delivery_areas')
          .select('*')
          .eq('is_active', true)
          .order('area_name', { ascending: true }),
      ]);

      if (catRes.data) setCategories(catRes.data);
      if (itemRes.data) setItems(itemRes.data);
      if (areaRes.data) setAreas(areaRes.data);
      setLoading(false);
    }

    loadStoreData();
  }, []);

  // Scroll to the selected category when entering Vertical Browse View
  useEffect(() => {
    if (verticalCategoryId && categoryRefs.current[verticalCategoryId]) {
      setTimeout(() => {
        categoryRefs.current[verticalCategoryId]?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 60);
    }
  }, [verticalCategoryId]);

  const categoryMap = useMemo(() => {
    const map: Record<string, Category> = {};
    categories.forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }, [categories]);

  const getPricing = (item: MenuItem) => {
    const original = Number(item.price);
    const catDiscount =
      item.category_id && categoryMap[item.category_id]
        ? categoryMap[item.category_id].discount_percent
        : 0;

    let final = original;
    if (
      item.discount_price !== null &&
      item.discount_price !== undefined &&
      Number(item.discount_price) > 0 &&
      Number(item.discount_price) < original
    ) {
      final = Number(item.discount_price);
    } else if (catDiscount > 0) {
      final = Math.round(original * (1 - catDiscount / 100));
    }

    const discountPercent =
      original > 0 && final < original
        ? Math.round(((original - final) / original) * 100)
        : 0;

    return { original, final, discountPercent };
  };

  const visibleItems = useMemo(() => {
    return menuMode === 'instant'
      ? items.filter((i) => i.is_instant_available)
      : items;
  }, [items, menuMode]);

  const dealItems = useMemo(
    () => visibleItems.filter((i) => i.is_deal),
    [visibleItems]
  );

  const addToCart = (item: MenuItem) => {
    const { original, final } = getPricing(item);
    setCart((prev) => {
      const existing = prev[item.id];
      return {
        ...prev,
        [item.id]: {
          item,
          qty: existing ? existing.qty + 1 : 1,
          originalPrice: original,
          finalPrice: final,
        },
      };
    });
  };

  const updateQty = (itemId: string, delta: number) => {
    setCart((prev) => {
      const existing = prev[itemId];
      if (!existing) return prev;
      const nextQty = existing.qty + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return {
        ...prev,
        [itemId]: { ...existing, qty: nextQty },
      };
    });
  };

  const cartList = Object.values(cart);
  const totalCount = cartList.reduce((sum, c) => sum + c.qty, 0);
  const subtotalOriginal = cartList.reduce(
    (sum, c) => sum + c.originalPrice * c.qty,
    0
  );
  const subtotalFinal = cartList.reduce(
    (sum, c) => sum + c.finalPrice * c.qty,
    0
  );
  const totalDiscount = subtotalOriginal - subtotalFinal;

  const selectedArea = areas.find((a) => a.id === selectedAreaId) || null;
  const deliveryCharge = selectedArea ? Number(selectedArea.delivery_charge) : 0;
  const grandTotal = subtotalFinal + deliveryCharge;

  const handleConfirmOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!supabase) {
      setErrorMsg(supabaseConfigError ?? 'Supabase is not configured.');
      return;
    }
    const client = supabase;

    if (
      !customerName.trim() ||
      !phone.trim() ||
      !selectedArea ||
      !streetAddress.trim()
    ) {
      setErrorMsg('Please fill in your name, phone, area, and street address.');
      return;
    }

    setSubmitting(true);

    const orderItemsPayload = cartList.map((c) => ({
      id: c.item.id,
      name: c.item.name,
      qty: c.qty,
      original_price: c.originalPrice,
      final_price: c.finalPrice,
      delivery_type: c.item.is_instant_available
        ? '1-Hour'
        : 'Pre-Order (24-48h)',
    }));

    const { error } = await client.from('orders').insert({
      customer_name: customerName.trim(),
      phone: phone.trim(),
      area_name: selectedArea.area_name,
      street_address: streetAddress.trim(),
      items: orderItemsPayload,
      subtotal: subtotalOriginal,
      discount_amount: totalDiscount,
      delivery_charge: deliveryCharge,
      total_amount: grandTotal,
      status: 'order_sent',
    });

    setSubmitting(false);

    if (error) {
      setErrorMsg('Could not place order. Please try again.');
      return;
    }

    const itemLines = cartList
      .map(
        (c) =>
          `• ${c.qty}x ${c.item.name} (${
            c.item.is_instant_available ? '1-Hr' : '24-48h'
          }) - Rs. ${c.finalPrice * c.qty}`
      )
      .join('\n');

    const message = [
      '*NEW ORDER — GUJRANWALA FOOD CRAZE*',
      '',
      `*Name:* ${customerName.trim()}`,
      `*Phone:* ${phone.trim()}`,
      `*Area:* ${selectedArea.area_name}`,
      `*Address:* ${streetAddress.trim()}`,
      '',
      '*Order Items:*',
      itemLines,
      '',
      `Subtotal: Rs. ${subtotalOriginal}`,
      totalDiscount > 0 ? `Discount Saved: -Rs. ${totalDiscount}` : null,
      `Delivery (${selectedArea.area_name}): Rs. ${deliveryCharge}`,
      `*GRAND TOTAL: Rs. ${grandTotal}*`,
    ]
      .filter(Boolean)
      .join('\n');

    const waUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
      message
    )}`;

    setCart({});
    setCheckoutOpen(false);
    window.open(waUrl, '_blank');
  };

  const renderCard = (
    item: MenuItem,
    options: { fullWidth?: boolean; isDealCard?: boolean } = {}
  ) => {
    const { fullWidth = false, isDealCard = false } = options;
    const { original, final, discountPercent } = getPricing(item);
    const qty = cart[item.id]?.qty || 0;

    return (
      <div
        key={item.id}
        className={`bg-white rounded-lg overflow-hidden shadow-sm flex flex-col justify-between shrink-0 ${
          isDealCard
            ? 'border-2 border-[#ffbd59]'
            : 'border border-[#1f140e]/10'
        } ${fullWidth ? 'w-full' : 'w-[215px] snap-start'}`}
      >
        <div>
          <div className="relative w-full aspect-square bg-[#ffbd59]/20 overflow-hidden">
            {item.image_url ? (
              <img
                src={item.image_url}
                alt={item.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center font-display text-sm text-[#1f140e]/40 uppercase">
                Homemade Dish
              </div>
            )}

            <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/45 to-transparent" />

            <span
              className={`absolute top-2 left-2 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                item.is_instant_available
                  ? 'bg-[#ffbd59] text-[#1f140e]'
                  : 'bg-[#1f140e]/90 text-[#fef2dc]'
              }`}
            >
              {item.is_instant_available ? '1-Hr Delivery' : '24-48h Pre-Order'}
            </span>

            {discountPercent > 0 && (
              <span className="absolute top-2 right-2 rounded bg-[#c40c18] text-[#fef2dc] px-2 py-0.5 text-[10px] font-bold uppercase">
                {discountPercent}% OFF
              </span>
            )}
          </div>

          <div className="p-3 pb-1.5">
            <h3 className="font-display text-lg leading-tight uppercase text-[#1f140e] line-clamp-1">
              {item.name}
            </h3>
            {item.description && (
              <p className="text-xs text-[#1f140e]/65 mt-0.5 line-clamp-1">
                {item.description}
              </p>
            )}
          </div>
        </div>

        <div className="px-3 pb-3 pt-1.5 flex items-center justify-between gap-2">
          <div>
            <span className="font-display text-lg text-[#c40c18]">
              Rs. {final}
            </span>
            {final < original && (
              <span className="text-xs text-[#1f140e]/45 line-through ml-1.5">
                Rs. {original}
              </span>
            )}
          </div>

          {qty === 0 ? (
            <button
              type="button"
              onClick={() => addToCart(item)}
              className="rounded-md bg-[#c40c18] text-[#fef2dc] font-display text-sm uppercase px-3.5 py-1.5 active:opacity-80"
            >
              ADD
            </button>
          ) : (
            <div className="flex items-center rounded-md border border-[#c40c18] bg-[#fef2dc] overflow-hidden">
              <button
                type="button"
                onClick={() => updateQty(item.id, -1)}
                className="px-2.5 py-1 font-bold text-[#c40c18] active:bg-[#c40c18] active:text-[#fef2dc]"
              >
                -
              </button>
              <span className="px-2 text-xs font-bold text-[#1f140e]">
                {qty}
              </span>
              <button
                type="button"
                onClick={() => updateQty(item.id, 1)}
                className="px-2.5 py-1 font-bold text-[#c40c18] active:bg-[#c40c18] active:text-[#fef2dc]"
              >
                +
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#fef2dc] pb-28">
      {/* Sticky Brand Header */}
      <header className="sticky top-0 z-30 bg-[#c40c18] text-[#fef2dc] border-b-2 border-[#ffbd59] shadow-sm">
        <div className="max-w-4xl mx-auto px-3 py-2.5 flex items-center justify-between">
          <div
            onClick={() => setVerticalCategoryId(null)}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <img
              src="/logo.png"
              alt="Gujranwala Food Craze"
              className="w-11 h-11 rounded-full object-cover border-2 border-[#ffbd59] bg-[#c40c18]"
            />
            <div>
              <h1 className="font-display text-xl leading-none uppercase tracking-wide">
                Gujranwala Food Craze
              </h1>
              <p className="text-[10px] text-[#ffbd59] uppercase tracking-wider mt-0.5">
                The Taste of Punjab
              </p>
            </div>
          </div>

          {verticalCategoryId && (
            <button
              type="button"
              onClick={() => setVerticalCategoryId(null)}
              className="rounded-md bg-[#ffbd59] text-[#1f140e] font-display text-xs uppercase px-3.5 py-1.5"
            >
              Home View
            </button>
          )}
        </div>

        {/* 1-Hour Available vs All Menu Switch */}
        <div className="max-w-4xl mx-auto px-3 pb-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMenuMode('all')}
            className={`rounded-md py-1.5 font-display text-sm uppercase border ${
              menuMode === 'all'
                ? 'bg-[#fef2dc] text-[#c40c18] border-[#fef2dc]'
                : 'bg-[#a60913] text-[#fef2dc] border-[#fef2dc]/30'
            }`}
          >
            All Menu (24-48h)
          </button>
          <button
            type="button"
            onClick={() => setMenuMode('instant')}
            className={`rounded-md py-1.5 font-display text-sm uppercase border ${
              menuMode === 'instant'
                ? 'bg-[#ffbd59] text-[#1f140e] border-[#ffbd59]'
                : 'bg-[#a60913] text-[#fef2dc] border-[#fef2dc]/30'
            }`}
          >
            Available Now (1-Hr)
          </button>
        </div>
      </header>

      {/* Creative Brand Hero Banner (Home View only) */}
      {!verticalCategoryId && !supabaseConfigError && (
        <section className="bg-gradient-to-r from-[#c40c18] to-[#8f060f] text-[#fef2dc] border-b-4 border-[#ffbd59]">
          <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
            <div>
              <span className="inline-block rounded bg-[#ffbd59] text-[#1f140e] font-bold text-[10px] uppercase px-2 py-0.5 mb-1.5">
                100% Homemade Kitchen
              </span>
              <h2 className="font-display text-2xl sm:text-3xl uppercase leading-none">
                Fresh Ghar Ka Khana
              </h2>
              <p className="text-xs text-[#fef2dc]/85 mt-1">
                Pre-order 24-48h ahead or grab 1-hour ready dishes across Gujranwala.
              </p>
            </div>
            <div className="hidden sm:flex flex-col items-end shrink-0 text-right">
              <span className="font-display text-lg text-[#ffbd59] uppercase">
                Order on WhatsApp
              </span>
              <span className="text-xs text-[#fef2dc]/80">0341 4912125</span>
            </div>
          </div>
        </section>
      )}

      {/* Quick Category Jump Strip */}
      {!loading && !supabaseConfigError && categories.length > 0 && (
        <div className="max-w-4xl mx-auto px-3 pt-3">
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setVerticalCategoryId(cat.id)}
                className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-bold uppercase border ${
                  verticalCategoryId === cat.id
                    ? 'bg-[#c40c18] text-[#fef2dc] border-[#c40c18]'
                    : 'bg-white text-[#1f140e] border-[#1f140e]/15'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <main className="max-w-4xl mx-auto px-3 pt-4">
        {loading ? (
          <div className="py-16 text-center font-display text-xl text-[#c40c18] uppercase">
            Loading Menu...
          </div>
        ) : supabaseConfigError ? (
          <div
            role="alert"
            className="rounded-lg border border-[#c40c18] bg-white p-6 text-center"
          >
            <h2 className="font-display text-xl uppercase text-[#c40c18]">
              Supabase Configuration Required
            </h2>
            <p className="mt-2 text-sm text-[#1f140e]">{supabaseConfigError}</p>
          </div>
        ) : verticalCategoryId ? (
          /* CONTINUOUS VERTICAL MENU VIEW */
          <div className="space-y-8">
            {categories.map((cat) => {
              const catItems = visibleItems.filter(
                (i) => i.category_id === cat.id
              );
              if (catItems.length === 0) return null;

              return (
                <section
                  key={cat.id}
                  ref={(el) => {
                    categoryRefs.current[cat.id] = el;
                  }}
                  className="scroll-mt-28"
                >
                  <div className="flex items-center justify-between border-b-2 border-[#c40c18] pb-1.5 mb-3">
                    <h2 className="font-display text-2xl uppercase text-[#1f140e]">
                      {cat.name}
                    </h2>
                    {cat.discount_percent > 0 && (
                      <span className="rounded bg-[#ffbd59] text-[#1f140e] font-bold text-xs px-2 py-0.5 uppercase">
                        {cat.discount_percent}% OFF
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {catItems.map((item) =>
                      renderCard(item, { fullWidth: true })
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          /* HORIZONTAL SWIPE HOME VIEW */
          <div className="space-y-6">
            {/* Highlighted Deals Section at Top */}
            {dealItems.length > 0 && (
              <section className="rounded-lg bg-[#ffbd59]/20 border border-[#ffbd59] p-3">
                <div className="flex items-center justify-between mb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-6 bg-[#c40c18] rounded-sm" />
                    <h2 className="font-display text-2xl uppercase text-[#c40c18]">
                      Hot Deals
                    </h2>
                  </div>
                  <span className="rounded bg-[#c40c18] text-[#fef2dc] text-[10px] font-bold px-2 py-0.5 uppercase">
                    Swipe Deals
                  </span>
                </div>
                <div className="flex gap-3 overflow-x-auto snap-x no-scrollbar pb-1">
                  {dealItems.map((item) =>
                    renderCard(item, { isDealCard: true })
                  )}
                </div>
              </section>
            )}

            {/* Main Menu Categories in Admin sort_order */}
            {categories.map((cat) => {
              const catItems = visibleItems.filter(
                (i) => i.category_id === cat.id
              );
              if (catItems.length === 0) return null;

              return (
                <section key={cat.id}>
                  <div className="flex items-center justify-between mb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-6 bg-[#c40c18] rounded-sm" />
                      <h2 className="font-display text-2xl uppercase text-[#1f140e]">
                        {cat.name}
                      </h2>
                      {cat.discount_percent > 0 && (
                        <span className="rounded bg-[#ffbd59] text-[#1f140e] text-[11px] font-bold px-2 py-0.5 uppercase">
                          {cat.discount_percent}% OFF
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setVerticalCategoryId(cat.id)}
                      className="rounded-md text-xs font-bold uppercase text-[#c40c18] border border-[#c40c18] px-3 py-1 bg-white active:bg-[#c40c18] active:text-[#fef2dc]"
                    >
                      See All
                    </button>
                  </div>

                  <div className="flex gap-3 overflow-x-auto snap-x no-scrollbar pb-1">
                    {catItems.map((item) => renderCard(item))}
                  </div>
                </section>
              );
            })}

            {visibleItems.length === 0 && (
              <div className="rounded-lg bg-white border border-[#1f140e]/10 p-8 text-center shadow-sm">
                <p className="font-display text-2xl uppercase text-[#c40c18]">
                  Menu Coming Right Up
                </p>
                <p className="text-xs text-[#1f140e]/65 mt-1">
                  Add your first dishes in the Admin panel and they will appear here.
                </p>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Always-On Floating WhatsApp Contact Button (Bottom Right) */}
      <a
        href={`https://wa.me/${WHATSAPP_NUMBER}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`fixed right-3 z-30 rounded-full bg-[#25D366] text-white font-display text-sm uppercase px-4 py-2.5 border-2 border-white shadow-lg ${
          totalCount > 0 ? 'bottom-20' : 'bottom-4'
        }`}
      >
        WhatsApp Us
      </a>

      {/* Sticky Bottom Cart Bar */}
      {totalCount > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 bg-[#c40c18] text-[#fef2dc] border-t-2 border-[#ffbd59] shadow-lg">
          <div className="max-w-4xl mx-auto px-3 py-3 flex items-center justify-between">
            <div>
              <p className="font-display text-lg leading-none uppercase">
                {totalCount} {totalCount === 1 ? 'Item' : 'Items'} | Rs.{' '}
                {subtotalFinal}
              </p>
              {totalDiscount > 0 && (
                <p className="text-[11px] text-[#ffbd59] mt-0.5">
                  You save Rs. {totalDiscount}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="rounded-md bg-[#ffbd59] text-[#1f140e] font-display text-base uppercase px-5 py-2 active:opacity-85"
            >
              View Cart
            </button>
          </div>
        </div>
      )}

      {/* Slide-Up Cart & WhatsApp Checkout Modal */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center">
          <div className="bg-[#fef2dc] w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-xl border-t-4 border-[#c40c18] p-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#1f140e]/15 pb-2.5 mb-3">
              <h2 className="font-display text-2xl uppercase text-[#c40c18]">
                Your Order Bill
              </h2>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="rounded-md border border-[#1f140e]/30 bg-white px-3 py-1 text-xs font-bold uppercase"
              >
                Close
              </button>
            </div>

            {/* Cart Items List */}
            <div className="space-y-2 mb-4">
              {cartList.map((c) => (
                <div
                  key={c.item.id}
                  className="rounded-md bg-white border border-[#1f140e]/10 p-2.5 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-display text-base uppercase leading-tight">
                      {c.item.name}
                    </p>
                    <p className="text-[11px] text-[#1f140e]/60">
                      {c.item.is_instant_available
                        ? '1-Hr Delivery'
                        : '24-48h Pre-Order'}{' '}
                      · Rs. {c.finalPrice} each
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center rounded border border-[#c40c18] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => updateQty(c.item.id, -1)}
                        className="px-2 py-0.5 font-bold text-[#c40c18]"
                      >
                        -
                      </button>
                      <span className="px-2 text-xs font-bold">{c.qty}</span>
                      <button
                        type="button"
                        onClick={() => updateQty(c.item.id, 1)}
                        className="px-2 py-0.5 font-bold text-[#c40c18]"
                      >
                        +
                      </button>
                    </div>
                    <span className="font-display text-base w-16 text-right">
                      Rs. {c.finalPrice * c.qty}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Customer Details Form */}
            <form onSubmit={handleConfirmOrder} className="space-y-3">
              <input
                type="text"
                placeholder="Your Full Name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
                className="w-full rounded-md bg-white border border-[#1f140e]/20 px-3 py-2.5 text-sm outline-none focus:border-[#c40c18]"
              />

              <input
                type="tel"
                placeholder="Phone Number (e.g. 0300 1234567)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                className="w-full rounded-md bg-white border border-[#1f140e]/20 px-3 py-2.5 text-sm outline-none focus:border-[#c40c18]"
              />

              <select
                value={selectedAreaId}
                onChange={(e) => setSelectedAreaId(e.target.value)}
                required
                className="w-full rounded-md bg-white border border-[#1f140e]/20 px-3 py-2.5 text-sm outline-none focus:border-[#c40c18]"
              >
                <option value="">Select Your Area in Gujranwala</option>
                {areas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.area_name} (Delivery: Rs. {area.delivery_charge})
                  </option>
                ))}
              </select>

              <input
                type="text"
                placeholder="House No, Street & Landmark"
                value={streetAddress}
                onChange={(e) => setStreetAddress(e.target.value)}
                required
                className="w-full rounded-md bg-white border border-[#1f140e]/20 px-3 py-2.5 text-sm outline-none focus:border-[#c40c18]"
              />

              {/* Bill Summary */}
              <div className="rounded-md bg-white border border-[#1f140e]/15 p-3 space-y-1 text-sm">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>Rs. {subtotalOriginal}</span>
                </div>
                {totalDiscount > 0 && (
                  <div className="flex justify-between text-[#c40c18] font-semibold">
                    <span>Discount Applied</span>
                    <span>-Rs. {totalDiscount}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Delivery Charges</span>
                  <span>
                    {selectedArea ? `Rs. ${deliveryCharge}` : 'Select Area'}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#1f140e]/15 pt-2 font-display text-xl text-[#c40c18]">
                  <span>Total Amount</span>
                  <span>Rs. {grandTotal}</span>
                </div>
              </div>

              {errorMsg && (
                <p className="text-xs font-semibold text-[#c40c18]">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-[#c40c18] text-[#fef2dc] font-display text-xl uppercase py-3 active:opacity-85 disabled:opacity-50"
              >
                {submitting ? 'Sending Order...' : 'Confirm Order on WhatsApp'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}