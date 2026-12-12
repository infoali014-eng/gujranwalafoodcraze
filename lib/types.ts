export interface Category {
  id: string;
  name: string;
  discount_percent: number;
  sort_order: number;
  is_active: boolean;
}

export interface MenuVariant {
  label: string;
  price: number;
  discount_price?: number | null;
}

export interface MenuItem {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  discount_price: number | null;
  variants?: MenuVariant[] | null;
  image_url: string | null;
  is_deal: boolean;
  is_instant_available: boolean;
  is_available: boolean;
}

export interface DeliveryArea {
  id: string;
  area_name: string;
  delivery_charge: number;
  is_active: boolean;
}

export interface CartItem {
  item: MenuItem;
  variantLabel: string | null;
  qty: number;
  originalPrice: number;
  finalPrice: number;
}