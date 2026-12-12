'use client';

import BulkImportTab from './BulkImportTab';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, supabaseConfigError } from '@/lib/supabase';
import { Category, DeliveryArea, MenuItem, MenuVariant } from '@/lib/types';

interface OrderItemJson {
  id: string;
  name: string;
  qty: number;
  original_price: number;
  final_price: number;
  delivery_type: string;
}

interface OrderRecord {
  id: string;
  customer_name: string;
  phone: string;
  area_name: string;
  street_address: string;
  items: OrderItemJson[];
  subtotal: number;
  discount_amount: number;
  delivery_charge: number;
  total_amount: number;
  status: 'order_sent' | 'confirmed' | 'delivered';
  created_at: string;
}

type AdminTab = 'menu' | 'bulk' | 'categories' | 'areas' | 'orders';

export default function AdminDashboardPage() {
  const router = useRouter();
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('menu');

  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [areas, setAreas] = useState<DeliveryArea[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [statusMsg, setStatusMsg] = useState('');

  // Dish Form State
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [dishName, setDishName] = useState('');
  const [dishCategoryId, setDishCategoryId] = useState('');
  const [dishDesc, setDishDesc] = useState('');
  const [dishPrice, setDishPrice] = useState('');
  const [dishDiscountPrice, setDishDiscountPrice] = useState('');
  const [dishImageUrl, setDishImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [dishIsDeal, setDishIsDeal] = useState(false);
  const [dishIsInstant, setDishIsInstant] = useState(false);
  const [dishVariants, setDishVariants] = useState<MenuVariant[]>([]);
  const [quickSizeItemId, setQuickSizeItemId] = useState<string | null>(null);
  const [quickVariants, setQuickVariants] = useState<MenuVariant[]>([]);
  const [dishIsAvailable, setDishIsAvailable] = useState(true);
  const [adminCatFilter, setAdminCatFilter] = useState('all');

  // Category Form State
  const [catName, setCatName] = useState('');
  const [catDiscount, setCatDiscount] = useState('0');
  const [catSortOrder, setCatSortOrder] = useState('1');

  // Area Form State
  const [areaName, setAreaName] = useState('');
  const [areaCharge, setAreaCharge] = useState('');

  const loadAllData = async () => {
    if (!supabase) return;
    const [catRes, itemRes, areaRes, orderRes] = await Promise.all([
      supabase
        .from('categories')
        .select('*')
        .order('sort_order', { ascending: true }),
      supabase
        .from('menu_items')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase
        .from('delivery_areas')
        .select('*')
        .order('area_name', { ascending: true }),
      supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false }),
    ]);

    if (catRes.data) setCategories(catRes.data);
    if (itemRes.data) setItems(itemRes.data);
    if (areaRes.data) setAreas(areaRes.data);
    if (orderRes.data) setOrders(orderRes.data as OrderRecord[]);
  };

  useEffect(() => {
    async function init() {
      if (!supabase) {
        setCheckingAuth(false);
        return;
      }
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        router.push('/admin/login');
        return;
      }
      await loadAllData();
      setCheckingAuth(false);
    }
    init();
  }, [router]);

  const notify = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(''), 3000);
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    router.push('/admin/login');
  };

  // --- MENU ITEM ACTIONS ---
  const resetDishForm = () => {
    setDishVariants([]);
    setEditingItemId(null);
    setDishName('');
    setDishCategoryId('');
    setDishDesc('');
    setDishPrice('');
    setDishDiscountPrice('');
    setDishImageUrl('');
    setDishIsDeal(false);
    setDishIsInstant(false);
    setDishIsAvailable(true);
  };

  const cropToSquareBlob = (file: File, size = 800): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onload = () => {
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;

        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas not supported'));
          return;
        }
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        URL.revokeObjectURL(objectUrl);
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Image conversion failed'));
          },
          'image/jpeg',
          0.85
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Could not read image'));
      };
      img.src = objectUrl;
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !supabase) return;

    setUploadingImage(true);
    try {
      const squareBlob = await cropToSquareBlob(file, 800);
      const fileName = `dish-${Date.now()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from('menu-images')
        .upload(fileName, squareBlob, {
          contentType: 'image/jpeg',
          upsert: false,
        });

      if (uploadError) {
        notify(`Upload error: ${uploadError.message}`);
        return;
      }

      const { data } = supabase.storage
        .from('menu-images')
        .getPublicUrl(fileName);

      setDishImageUrl(data.publicUrl);
      notify('1:1 image uploaded.');
    } catch {
      notify('Could not process image.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;

    const cleanVariants = dishVariants
      .filter((v) => v.label.trim() && Number(v.price) > 0)
      .map((v) => ({
        label: v.label.trim(),
        price: Number(v.price),
        discount_price:
          v.discount_price && Number(v.discount_price) > 0
            ? Number(v.discount_price)
            : null,
      }));

    const basePrice =
      cleanVariants.length > 0
        ? Math.min(...cleanVariants.map((v) => v.price))
        : Number(dishPrice);

    const payload = {
      name: dishName.trim(),
      category_id: dishCategoryId || null,
      description: dishDesc.trim() || null,
      price: basePrice,
      discount_price:
        cleanVariants.length === 0 &&
        dishDiscountPrice &&
        Number(dishDiscountPrice) > 0
          ? Number(dishDiscountPrice)
          : null,
      variants: cleanVariants.length > 0 ? cleanVariants : null,
      image_url: dishImageUrl.trim() || null,
      is_deal: dishIsDeal,
      is_instant_available: dishIsInstant,
      is_available: dishIsAvailable,
    };

    if (editingItemId) {
      const { error } = await supabase
        .from('menu_items')
        .update(payload)
        .eq('id', editingItemId);
      if (error) {
        notify(`Error: ${error.message}`);
        return;
      }
      notify('Dish updated.');
      resetDishForm();
      loadAllData();
    } else {
      const { error } = await supabase.from('menu_items').insert(payload);
      if (error) {
        notify(`Error: ${error.message}`);
        return;
      }
      notify('Dish added.');
      resetDishForm();
      loadAllData();
    }
  };

  const startEditDish = (item: MenuItem) => {
    setDishVariants(item.variants || []);
    setEditingItemId(item.id);
    setDishName(item.name);
    setDishCategoryId(item.category_id || '');
    setDishDesc(item.description || '');
    setDishPrice(String(item.price));
    setDishDiscountPrice(
      item.discount_price !== null ? String(item.discount_price) : ''
    );
    setDishImageUrl(item.image_url || '');
    setDishIsDeal(item.is_deal);
    setDishIsInstant(item.is_instant_available);
    setDishIsAvailable(item.is_available);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleDishField = async (
    item: MenuItem,
    field: 'is_instant_available' | 'is_deal' | 'is_available'
  ) => {
    if (!supabase) return;
    await supabase
      .from('menu_items')
      .update({ [field]: !item[field] })
      .eq('id', item.id);
    loadAllData();
  };

  const deleteDish = async (id: string) => {
    if (!supabase) return;
    await supabase.from('menu_items').delete().eq('id', id);
    notify('Dish deleted.');
    loadAllData();
  };

  const openQuickSizes = (item: MenuItem) => {
    if (quickSizeItemId === item.id) {
      setQuickSizeItemId(null);
      return;
    }
    setQuickSizeItemId(item.id);
    setQuickVariants(
      item.variants && item.variants.length > 0
        ? item.variants
        : [
            {
              label: 'Half KG',
              price: Math.round(Number(item.price) / 2),
              discount_price: null,
            },
            {
              label: 'Full KG',
              price: Number(item.price),
              discount_price: null,
            },
          ]
    );
  };

  const saveQuickSizes = async (item: MenuItem) => {
    if (!supabase) return;
    const cleanVariants = quickVariants
      .filter((v) => v.label.trim() && Number(v.price) > 0)
      .map((v) => ({
        label: v.label.trim(),
        price: Number(v.price),
        discount_price:
          v.discount_price && Number(v.discount_price) > 0
            ? Number(v.discount_price)
            : null,
      }));

    const basePrice =
      cleanVariants.length > 0
        ? Math.min(...cleanVariants.map((v) => v.price))
        : Number(item.price);

    const { error } = await supabase
      .from('menu_items')
      .update({
        variants: cleanVariants.length > 0 ? cleanVariants : null,
        price: basePrice,
      })
      .eq('id', item.id);

    if (error) {
      notify(`Error: ${error.message}`);
      return;
    }

    setQuickSizeItemId(null);
    notify('Sizes updated.');
    loadAllData();
  };

  // --- CATEGORY ACTIONS ---
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const { error } = await supabase.from('categories').insert({
      name: catName.trim(),
      discount_percent: Number(catDiscount) || 0,
      sort_order: Number(catSortOrder) || 0,
      is_active: true,
    });
    if (error) {
      notify(`Error: ${error.message}`);
      return;
    }
    setCatName('');
    setCatDiscount('0');
    setCatSortOrder(String(categories.length + 1));
    notify('Category added.');
    loadAllData();
  };

  const updateCategoryField = async (
    id: string,
    updates: Partial<Category>
  ) => {
    if (!supabase) return;
    await supabase.from('categories').update(updates).eq('id', id);
    notify('Category updated.');
    loadAllData();
  };

  const deleteCategory = async (id: string) => {
    if (!supabase) return;
    await supabase.from('categories').delete().eq('id', id);
    notify('Category removed.');
    loadAllData();
  };

  // --- DELIVERY AREA ACTIONS ---
  const handleAddArea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const { error } = await supabase.from('delivery_areas').insert({
      area_name: areaName.trim(),
      delivery_charge: Number(areaCharge) || 0,
      is_active: true,
    });
    if (error) {
      notify(`Error: ${error.message}`);
      return;
    }
    setAreaName('');
    setAreaCharge('');
    notify('Delivery area added.');
    loadAllData();
  };

  const updateAreaCharge = async (id: string, charge: number) => {
    if (!supabase) return;
    await supabase
      .from('delivery_areas')
      .update({ delivery_charge: charge })
      .eq('id', id);
    notify('Delivery charge updated.');
    loadAllData();
  };

  const toggleAreaActive = async (area: DeliveryArea) => {
    if (!supabase) return;
    await supabase
      .from('delivery_areas')
      .update({ is_active: !area.is_active })
      .eq('id', area.id);
    loadAllData();
  };

  const deleteArea = async (id: string) => {
    if (!supabase) return;
    await supabase.from('delivery_areas').delete().eq('id', id);
    notify('Area deleted.');
    loadAllData();
  };

  // --- ORDER & ANALYTICS ACTIONS ---
  const confirmOrder = async (id: string) => {
    if (!supabase) return;
    await supabase
      .from('orders')
      .update({ status: 'confirmed' })
      .eq('id', id);
    notify('Order confirmed and saved to analytics.');
    loadAllData();
  };

  const markDelivered = async (id: string) => {
    if (!supabase) return;
    await supabase
      .from('orders')
      .update({ status: 'delivered' })
      .eq('id', id);
    notify('Order marked delivered.');
    loadAllData();
  };

  const removeUnconfirmedOrder = async (id: string) => {
    if (!supabase) return;
    await supabase.from('orders').delete().eq('id', id);
    notify('Unconfirmed order removed.');
    loadAllData();
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#fef2dc] flex items-center justify-center font-display text-xl text-[#c40c18] uppercase">
        Loading Admin...
      </div>
    );
  }

  if (supabaseConfigError) {
    return (
      <div className="min-h-screen bg-[#fef2dc] p-6 text-center">
        <p className="font-display text-xl text-[#c40c18]">
          {supabaseConfigError}
        </p>
      </div>
    );
  }

  const pendingOrders = orders.filter((o) => o.status === 'order_sent');
  const confirmedOrders = orders.filter(
    (o) => o.status === 'confirmed' || o.status === 'delivered'
  );
  const totalRevenue = confirmedOrders.reduce(
    (sum, o) => sum + Number(o.total_amount),
    0
  );
  const totalDiscountsGiven = confirmedOrders.reduce(
    (sum, o) => sum + Number(o.discount_amount),
    0
  );

  return (
    <div className="min-h-screen bg-[#fef2dc] pb-12">
      {/* Admin Header */}
      <header className="sticky top-0 z-30 bg-[#c40c18] text-[#fef2dc] border-b-2 border-[#ffbd59] shadow-sm">
        <div className="max-w-4xl mx-auto px-3 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="Gujranwala Food Craze"
              className="w-10 h-10 rounded-full object-cover border-2 border-[#ffbd59]"
            />
            <div>
              <h1 className="font-display text-xl uppercase leading-none">
                Admin Panel
              </h1>
              <p className="text-[10px] text-[#ffbd59] uppercase">
                Gujranwala Food Craze
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="/"
              className="rounded-md bg-[#ffbd59] text-[#1f140e] font-display text-xs uppercase px-3 py-1.5"
            >
              View Store
            </a>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-md border border-[#fef2dc]/50 text-[#fef2dc] font-display text-xs uppercase px-3 py-1.5"
            >
              Sign Out
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-4xl mx-auto px-3 pb-2.5 grid grid-cols-5 gap-1.5">
          {(
            [
              ['menu', 'Menu & Deals'],
              ['bulk', 'Bulk Import'],
              ['categories', 'Categories'],
              ['areas', 'Areas'],
              ['orders', `Orders (${pendingOrders.length})`],
            ] as const
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              className={`rounded-md py-1.5 font-display text-xs sm:text-sm uppercase border ${
                activeTab === tabKey
                  ? 'bg-[#fef2dc] text-[#c40c18] border-[#fef2dc]'
                  : 'bg-[#a60913] text-[#fef2dc] border-[#fef2dc]/30'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-3 pt-4 space-y-5">
        {statusMsg && (
          <div className="rounded-md bg-[#ffbd59] text-[#1f140e] px-3 py-2 text-xs font-bold uppercase text-center">
            {statusMsg}
          </div>
        )}

        {/* TAB 1: MENU & DEALS */}
        {activeTab === 'menu' && (
          <div className="space-y-5">
            <form
              onSubmit={handleSaveDish}
              className="bg-white rounded-lg border border-[#1f140e]/15 p-4 space-y-3 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl uppercase text-[#c40c18]">
                  {editingItemId ? 'Edit Dish' : 'Add New Dish'}
                </h2>
                {editingItemId && (
                  <button
                    type="button"
                    onClick={resetDishForm}
                    className="text-xs font-bold uppercase text-[#1f140e]/60"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  placeholder="Dish Name (e.g. Chicken Karahi 1kg)"
                  value={dishName}
                  onChange={(e) => setDishName(e.target.value)}
                  required
                  className="rounded-md border border-[#1f140e]/20 px-3 py-2 text-sm outline-none focus:border-[#c40c18]"
                />
                <select
                  value={dishCategoryId}
                  onChange={(e) => setDishCategoryId(e.target.value)}
                  required
                  className="rounded-md border border-[#1f140e]/20 px-3 py-2 text-sm outline-none focus:border-[#c40c18]"
                >
                  <option value="">Select Category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  placeholder="Price (Rs.)"
                  value={dishPrice}
                  onChange={(e) => setDishPrice(e.target.value)}
                  required={dishVariants.length === 0}
                  className="rounded-md border border-[#1f140e]/20 px-3 py-2 text-sm outline-none focus:border-[#c40c18]"
                />
                <input
                  type="number"
                  placeholder="Discount Price (Optional Rs.)"
                  value={dishDiscountPrice}
                  onChange={(e) => setDishDiscountPrice(e.target.value)}
                  className="rounded-md border border-[#1f140e]/20 px-3 py-2 text-sm outline-none focus:border-[#c40c18]"
                />
              </div>

              <input
                type="text"
                placeholder="Short Description (1 line)"
                value={dishDesc}
                onChange={(e) => setDishDesc(e.target.value)}
                className="w-full rounded-md border border-[#1f140e]/20 px-3 py-2 text-sm outline-none focus:border-[#c40c18]"
              />

              <div className="flex items-center gap-3">
                {dishImageUrl ? (
                  <img
                    src={dishImageUrl}
                    alt="Preview"
                    className="w-16 h-16 aspect-square rounded-md object-cover border border-[#1f140e]/20 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 aspect-square rounded-md bg-[#ffbd59]/20 border border-dashed border-[#1f140e]/30 flex items-center justify-center text-[10px] font-bold uppercase text-[#1f140e]/50 shrink-0">
                    1:1
                  </div>
                )}

                <label className="flex-1 rounded-md border border-[#1f140e]/20 px-3 py-2 text-xs font-semibold cursor-pointer bg-[#fef2dc]">
                  {uploadingImage
                    ? 'Uploading 1:1 Image...'
                    : dishImageUrl
                    ? 'Change Dish Photo (1:1 Square)'
                    : 'Upload Dish Photo (Auto 1:1 Square)'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    disabled={uploadingImage}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Optional Size / Price Variants */}
              <div className="rounded-md bg-[#fef2dc] border border-[#1f140e]/15 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-[#1f140e]">
                    Size Options (Optional — e.g. Half KG, Full KG)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDishVariants((prev) => [
                        ...prev,
                        { label: '', price: 0, discount_price: null },
                      ])
                    }
                    className="rounded bg-[#c40c18] text-[#fef2dc] px-2.5 py-1 text-[11px] font-bold uppercase"
                  >
                    + Add Size
                  </button>
                </div>

                {dishVariants.map((v, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center"
                  >
                    <input
                      type="text"
                      placeholder="Size (e.g. Half KG)"
                      value={v.label}
                      onChange={(e) =>
                        setDishVariants((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, label: e.target.value } : item
                          )
                        )
                      }
                      className="rounded border border-[#1f140e]/20 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      placeholder="Price (Rs.)"
                      value={v.price || ''}
                      onChange={(e) =>
                        setDishVariants((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, price: Number(e.target.value) }
                              : item
                          )
                        )
                      }
                      className="rounded border border-[#1f140e]/20 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      placeholder="Discount Price (Opt.)"
                      value={v.discount_price || ''}
                      onChange={(e) =>
                        setDishVariants((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  discount_price: e.target.value
                                    ? Number(e.target.value)
                                    : null,
                                }
                              : item
                          )
                        )
                      }
                      className="rounded border border-[#1f140e]/20 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDishVariants((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="text-xs font-bold uppercase text-[#c40c18] text-left sm:text-center"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-xs font-semibold">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={dishIsDeal}
                    onChange={(e) => setDishIsDeal(e.target.checked)}
                  />
                  Show in Hot Deals
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={dishIsInstant}
                    onChange={(e) => setDishIsInstant(e.target.checked)}
                  />
                  Available Now (1-Hr Delivery)
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={dishIsAvailable}
                    onChange={(e) => setDishIsAvailable(e.target.checked)}
                  />
                  Visible on Menu
                </label>
              </div>

              <button
                type="submit"
                className="w-full rounded-md bg-[#c40c18] text-[#fef2dc] font-display text-lg uppercase py-2.5"
              >
                {editingItemId ? 'Update Dish' : 'Add Dish to Menu'}
              </button>
            </form>

            {/* Existing Dishes List (Grouped & Sorted by Category) */}
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl uppercase text-[#1f140e]">
                  Menu Items ({items.length})
                </h2>
                <select
                  value={adminCatFilter}
                  onChange={(e) => setAdminCatFilter(e.target.value)}
                  className="rounded-md bg-white border border-[#1f140e]/20 px-3 py-1.5 text-xs font-semibold outline-none focus:border-[#c40c18]"
                >
                  <option value="all">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                  <option value="uncategorized">Uncategorized</option>
                </select>
              </div>

              {[
                ...categories.map((c) => ({
                  id: c.id,
                  name: c.name,
                  list: items
                    .filter((i) => i.category_id === c.id)
                    .sort((a, b) => a.name.localeCompare(b.name)),
                })),
                {
                  id: 'uncategorized',
                  name: 'Uncategorized',
                  list: items
                    .filter((i) => !i.category_id)
                    .sort((a, b) => a.name.localeCompare(b.name)),
                },
              ]
                .filter(
                  (group) =>
                    group.list.length > 0 &&
                    (adminCatFilter === 'all' || adminCatFilter === group.id)
                )
                .map((group) => (
                  <div key={group.id} className="space-y-2">
                    <div className="flex items-center justify-between border-b-2 border-[#c40c18] pb-1">
                      <h3 className="font-display text-lg uppercase text-[#c40c18]">
                        {group.name}
                      </h3>
                      <span className="text-xs font-bold text-[#1f140e]/60 uppercase">
                        {group.list.length} items
                      </span>
                    </div>

                    {group.list.map((item) => (
                      <div
                        key={item.id}
                        className="bg-white rounded-lg border border-[#1f140e]/15 p-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            {item.image_url ? (
                              <img
                                src={item.image_url}
                                alt={item.name}
                                className="w-14 h-14 rounded-md object-cover shrink-0"
                              />
                            ) : (
                              <div className="w-14 h-14 rounded-md bg-[#ffbd59]/25 shrink-0" />
                            )}
                            <div>
                              <h4 className="font-display text-lg uppercase leading-tight">
                                {item.name}
                              </h4>
                              <p className="text-xs text-[#1f140e]/70">
                                Rs. {item.price}
                                {item.discount_price
                                  ? ` (Discount: Rs. ${item.discount_price})`
                                  : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                toggleDishField(item, 'is_instant_available')
                              }
                              className={`rounded px-2.5 py-1 text-[11px] font-bold uppercase ${
                                item.is_instant_available
                                  ? 'bg-[#ffbd59] text-[#1f140e]'
                                  : 'bg-neutral-200 text-neutral-700'
                              }`}
                            >
                              {item.is_instant_available
                                ? '1-Hr ON'
                                : '1-Hr OFF'}
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleDishField(item, 'is_deal')}
                              className={`rounded px-2.5 py-1 text-[11px] font-bold uppercase ${
                                item.is_deal
                                  ? 'bg-[#c40c18] text-[#fef2dc]'
                                  : 'bg-neutral-200 text-neutral-700'
                              }`}
                            >
                              {item.is_deal ? 'Deal ON' : 'Deal OFF'}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                toggleDishField(item, 'is_available')
                              }
                              className={`rounded px-2.5 py-1 text-[11px] font-bold uppercase ${
                                item.is_available
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-neutral-200 text-neutral-700'
                              }`}
                            >
                              {item.is_available ? 'Visible' : 'Hidden'}
                            </button>

                            <button
                              type="button"
                              onClick={() => startEditDish(item)}
                              className="rounded border border-[#1f140e]/30 px-2.5 py-1 text-[11px] font-bold uppercase"
                            >
                              Edit
                            </button>

                            <button
                              type="button"
                              onClick={() => openQuickSizes(item)}
                              className="rounded border border-[#c40c18] bg-[#fef2dc] text-[#c40c18] px-2.5 py-1 text-[11px] font-bold uppercase"
                            >
                              Sizes ({item.variants?.length || 0})
                            </button>

                            <button
                              type="button"
                              onClick={() => deleteDish(item.id)}
                              className="rounded border border-[#c40c18] text-[#c40c18] px-2.5 py-1 text-[11px] font-bold uppercase"
                            >
                              Delete
                            </button>
                          </div>
                        </div>

                        {quickSizeItemId === item.id && (
                          <div className="w-full mt-3 pt-3 border-t border-[#1f140e]/10 space-y-2">
                            {quickVariants.map((v, idx) => (
                              <div
                                key={idx}
                                className="grid grid-cols-4 gap-1.5 items-center"
                              >
                                <input
                                  type="text"
                                  placeholder="Size"
                                  value={v.label}
                                  onChange={(e) =>
                                    setQuickVariants((prev) =>
                                      prev.map((x, i) =>
                                        i === idx
                                          ? { ...x, label: e.target.value }
                                          : x
                                      )
                                    )
                                  }
                                  className="rounded border border-[#1f140e]/20 px-2 py-1 text-xs"
                                />
                                <input
                                  type="number"
                                  placeholder="Price"
                                  value={v.price || ''}
                                  onChange={(e) =>
                                    setQuickVariants((prev) =>
                                      prev.map((x, i) =>
                                        i === idx
                                          ? {
                                              ...x,
                                              price: Number(e.target.value),
                                            }
                                          : x
                                      )
                                    )
                                  }
                                  className="rounded border border-[#1f140e]/20 px-2 py-1 text-xs"
                                />
                                <input
                                  type="number"
                                  placeholder="Disc. (Opt)"
                                  value={v.discount_price || ''}
                                  onChange={(e) =>
                                    setQuickVariants((prev) =>
                                      prev.map((x, i) =>
                                        i === idx
                                          ? {
                                              ...x,
                                              discount_price: e.target.value
                                                ? Number(e.target.value)
                                                : null,
                                            }
                                          : x
                                      )
                                    )
                                  }
                                  className="rounded border border-[#1f140e]/20 px-2 py-1 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setQuickVariants((prev) =>
                                      prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="text-[11px] font-bold uppercase text-[#c40c18]"
                                >
                                  Remove
                                </button>
                              </div>
                            ))}

                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setQuickVariants((prev) => [
                                    ...prev,
                                    { label: '', price: 0, discount_price: null },
                                  ])
                                }
                                className="rounded border border-[#1f140e]/25 px-2.5 py-1 text-[11px] font-bold uppercase"
                              >
                                + Add Row
                              </button>
                              <button
                                type="button"
                                onClick={() => saveQuickSizes(item)}
                                className="rounded bg-[#c40c18] text-[#fef2dc] px-3 py-1 text-[11px] font-bold uppercase"
                              >
                                Save Sizes
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* TAB 2: BULK IMPORT */}
        {activeTab === 'bulk' && (
          <BulkImportTab
            categories={categories}
            onSuccess={loadAllData}
            notify={notify}
          />
        )}

        {/* TAB 3: CATEGORIES, ORDERING & CATEGORY DISCOUNTS */}
        {activeTab === 'categories' && (
          <div className="space-y-5">
            <form
              onSubmit={handleAddCategory}
              className="bg-white rounded-lg border border-[#1f140e]/15 p-4 space-y-3 shadow-sm"
            >
              <h2 className="font-display text-xl uppercase text-[#c40c18]">
                Add Category
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  placeholder="Category Name"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  required
                  className="rounded-md border border-[#1f140e]/20 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  placeholder="Discount % (0-100)"
                  value={catDiscount}
                  onChange={(e) => setCatDiscount(e.target.value)}
                  min={0}
                  max={100}
                  className="rounded-md border border-[#1f140e]/20 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  placeholder="Display Order (1, 2, 3...)"
                  value={catSortOrder}
                  onChange={(e) => setCatSortOrder(e.target.value)}
                  className="rounded-md border border-[#1f140e]/20 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-md bg-[#c40c18] text-[#fef2dc] font-display text-lg uppercase py-2"
              >
                Add Category
              </button>
            </form>

            <div className="space-y-2">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="bg-white rounded-lg border border-[#1f140e]/15 p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <h3 className="font-display text-lg uppercase">
                      {cat.name}
                    </h3>
                    <p className="text-xs text-[#1f140e]/60">
                      Order: {cat.sort_order} · Discount: {cat.discount_percent}%
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-xs font-semibold flex items-center gap-1">
                      Order:
                      <input
                        type="number"
                        defaultValue={cat.sort_order}
                        onBlur={(e) =>
                          updateCategoryField(cat.id, {
                            sort_order: Number(e.target.value),
                          })
                        }
                        className="w-14 rounded border border-[#1f140e]/20 px-1.5 py-1 text-xs"
                      />
                    </label>

                    <label className="text-xs font-semibold flex items-center gap-1">
                      Disc %:
                      <input
                        type="number"
                        defaultValue={cat.discount_percent}
                        min={0}
                        max={100}
                        onBlur={(e) =>
                          updateCategoryField(cat.id, {
                            discount_percent: Number(e.target.value),
                          })
                        }
                        className="w-14 rounded border border-[#1f140e]/20 px-1.5 py-1 text-xs"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        updateCategoryField(cat.id, {
                          is_active: !cat.is_active,
                        })
                      }
                      className={`rounded px-2.5 py-1 text-[11px] font-bold uppercase ${
                        cat.is_active
                          ? 'bg-emerald-600 text-white'
                          : 'bg-neutral-200 text-neutral-700'
                      }`}
                    >
                      {cat.is_active ? 'Active' : 'Hidden'}
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteCategory(cat.id)}
                      className="rounded border border-[#c40c18] text-[#c40c18] px-2.5 py-1 text-[11px] font-bold uppercase"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: DELIVERY AREAS */}
        {activeTab === 'areas' && (
          <div className="space-y-5">
            <form
              onSubmit={handleAddArea}
              className="bg-white rounded-lg border border-[#1f140e]/15 p-4 space-y-3 shadow-sm"
            >
              <h2 className="font-display text-xl uppercase text-[#c40c18]">
                Add Gujranwala Delivery Area
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  placeholder="Area Name (e.g. People's Colony)"
                  value={areaName}
                  onChange={(e) => setAreaName(e.target.value)}
                  required
                  className="rounded-md border border-[#1f140e]/20 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  placeholder="Delivery Charge (Rs.)"
                  value={areaCharge}
                  onChange={(e) => setAreaCharge(e.target.value)}
                  required
                  className="rounded-md border border-[#1f140e]/20 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-md bg-[#c40c18] text-[#fef2dc] font-display text-lg uppercase py-2"
              >
                Add Delivery Area
              </button>
            </form>

            <div className="space-y-2">
              {areas.map((area) => (
                <div
                  key={area.id}
                  className="bg-white rounded-lg border border-[#1f140e]/15 p-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="font-display text-lg uppercase">
                    {area.area_name}
                  </span>

                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold flex items-center gap-1">
                      Rs.
                      <input
                        type="number"
                        defaultValue={area.delivery_charge}
                        onBlur={(e) =>
                          updateAreaCharge(area.id, Number(e.target.value))
                        }
                        className="w-20 rounded border border-[#1f140e]/20 px-2 py-1 text-xs"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => toggleAreaActive(area)}
                      className={`rounded px-2.5 py-1 text-[11px] font-bold uppercase ${
                        area.is_active
                          ? 'bg-emerald-600 text-white'
                          : 'bg-neutral-200 text-neutral-700'
                      }`}
                    >
                      {area.is_active ? 'Active' : 'Hidden'}
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteArea(area.id)}
                      className="rounded border border-[#c40c18] text-[#c40c18] px-2.5 py-1 text-[11px] font-bold uppercase"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: ORDERS & ANALYTICS */}
        {activeTab === 'orders' && (
          <div className="space-y-5">
            {/* Analytics Summary */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="bg-white rounded-lg border border-[#1f140e]/15 p-3 text-center">
                <p className="text-[11px] uppercase text-[#1f140e]/60 font-bold">
                  Confirmed Orders
                </p>
                <p className="font-display text-2xl text-[#c40c18]">
                  {confirmedOrders.length}
                </p>
              </div>
              <div className="bg-white rounded-lg border border-[#1f140e]/15 p-3 text-center">
                <p className="text-[11px] uppercase text-[#1f140e]/60 font-bold">
                  Total Revenue
                </p>
                <p className="font-display text-2xl text-[#c40c18]">
                  Rs. {totalRevenue}
                </p>
              </div>
              <div className="bg-white rounded-lg border border-[#1f140e]/15 p-3 text-center">
                <p className="text-[11px] uppercase text-[#1f140e]/60 font-bold">
                  Discounts Given
                </p>
                <p className="font-display text-2xl text-[#1f140e]">
                  Rs. {totalDiscountsGiven}
                </p>
              </div>
            </div>

            {/* Pending WhatsApp Verification */}
            <div>
              <h2 className="font-display text-xl uppercase text-[#c40c18] mb-2">
                Pending WhatsApp Confirmation ({pendingOrders.length})
              </h2>
              <div className="space-y-2.5">
                {pendingOrders.map((order) => (
                  <div
                    key={order.id}
                    className="bg-white rounded-lg border-2 border-[#ffbd59] p-3 space-y-2"
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-display text-lg uppercase">
                          {order.customer_name} · {order.phone}
                        </p>
                        <p className="text-xs text-[#1f140e]/70">
                          {order.area_name} — {order.street_address}
                        </p>
                      </div>
                      <span className="font-display text-xl text-[#c40c18]">
                        Rs. {order.total_amount}
                      </span>
                    </div>

                    <div className="text-xs bg-[#fef2dc] p-2 rounded space-y-0.5">
                      {order.items?.map((it, idx) => (
                        <div key={idx}>
                          {it.qty}x {it.name} ({it.delivery_type}) — Rs.{' '}
                          {it.final_price * it.qty}
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => confirmOrder(order.id)}
                        className="flex-1 rounded-md bg-emerald-600 text-white font-display text-sm uppercase py-2"
                      >
                        Confirm Order
                      </button>
                      <button
                        type="button"
                        onClick={() => removeUnconfirmedOrder(order.id)}
                        className="flex-1 rounded-md border border-[#c40c18] text-[#c40c18] font-display text-sm uppercase py-2"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
                {pendingOrders.length === 0 && (
                  <p className="text-xs text-[#1f140e]/60">
                    No pending WhatsApp orders right now.
                  </p>
                )}
              </div>
            </div>

            {/* Confirmed Orders History */}
            <div>
              <h2 className="font-display text-xl uppercase text-[#1f140e] mb-2">
                Confirmed Orders ({confirmedOrders.length})
              </h2>
              <div className="space-y-2">
                {confirmedOrders.map((order) => (
                  <div
                    key={order.id}
                    className="bg-white rounded-lg border border-[#1f140e]/15 p-3 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-display text-base uppercase">
                        {order.customer_name} · Rs. {order.total_amount}
                      </p>
                      <p className="text-xs text-[#1f140e]/60">
                        {order.area_name} · {order.status.toUpperCase()}
                      </p>
                    </div>
                    {order.status === 'confirmed' && (
                      <button
                        type="button"
                        onClick={() => markDelivered(order.id)}
                        className="rounded-md bg-[#c40c18] text-[#fef2dc] font-display text-xs uppercase px-3 py-1.5"
                      >
                        Mark Delivered
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}