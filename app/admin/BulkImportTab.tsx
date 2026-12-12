'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Category, MenuVariant } from '@/lib/types';

interface BulkRow {
  localId: string;
  name: string;
  category: string;
  price: string;
  discount_price: string;
  description: string;
  variants: string;
  is_deal: boolean;
  is_instant_available: boolean;
  photoId: string | null;
}

interface TrayPhoto {
  id: string;
  name: string;
  previewUrl: string;
  blob: Blob;
}

interface Props {
  categories: Category[];
  onSuccess: () => Promise<void> | void;
  notify: (msg: string) => void;
}

function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell.trim());
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell.trim());
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c !== ''));
}

function toBool(val: string | undefined): boolean {
  if (!val) return false;
  return ['true', '1', 'yes', 'y'].includes(val.trim().toLowerCase());
}

// Parses "Half KG:950:850 | Full KG:1800:1650" or "Half KG:950 | Full KG:1800"
function parseVariants(raw: string | undefined): MenuVariant[] | null {
  if (!raw || !raw.trim()) return null;

  const list = raw
    .split('|')
    .map((part) => {
      const [label, priceStr, discStr] = part.split(':').map((s) => s.trim());
      const price = Number(priceStr);
      const discount_price =
        discStr && Number(discStr) > 0 ? Number(discStr) : null;
      if (!label || !(price > 0)) return null;
      return { label, price, discount_price };
    })
    .filter(Boolean) as MenuVariant[];

  return list.length > 0 ? list : null;
}

function cropToSquareBlob(file: File, size = 800): Promise<Blob> {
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
}

export default function BulkImportTab({ categories, onSuccess, notify }: Props) {
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [photoTray, setPhotoTray] = useState<TrayPhoto[]>([]);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [processingPhotos, setProcessingPhotos] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [progressText, setProgressText] = useState('');

  const handleDownloadTemplate = () => {
    const csvContent = [
      'name,category,price,discount_price,description,is_deal,is_instant_available,variants',
      'Chicken Karahi,Desi Specials,950,,"Fresh homemade desi ghee karahi",false,true,"Half KG:950:850 | Full KG:1800:1650"',
      'Family Biryani Deal,Homemade Deals,2500,2200,"2kg Chicken Biryani with Raita & Salad",true,false,',
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gujranwala-food-craze-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const text = await file.text();
    const parsed = parseCSV(text);
    if (parsed.length < 2) {
      notify('Error: CSV file has no data rows.');
      return;
    }

    const headers = parsed[0].map((h) => h.toLowerCase());
    const idx = (col: string) => headers.indexOf(col);

    const importedRows: BulkRow[] = parsed.slice(1).map((cols, i) => ({
      localId: `row-${Date.now()}-${i}`,
      name: cols[idx('name')] || '',
      category: cols[idx('category')] || '',
      price: cols[idx('price')] || '',
      discount_price: cols[idx('discount_price')] || '',
      description: cols[idx('description')] || '',
      variants: idx('variants') >= 0 ? cols[idx('variants')] || '' : '',
      is_deal: toBool(cols[idx('is_deal')]),
      is_instant_available: toBool(cols[idx('is_instant_available')]),
      photoId: null,
    }));

    setRows((prev) => [...prev, ...importedRows]);
    notify(`Loaded ${importedRows.length} dishes from CSV.`);
    e.target.value = '';
  };

  const handleAddBlankRow = () => {
    setRows((prev) => [
      ...prev,
      {
        localId: `row-${Date.now()}-${Math.random()}`,
        name: '',
        category: categories[0]?.name || '',
        price: '',
        discount_price: '',
        description: '',
        variants: '',
        is_deal: false,
        is_instant_available: false,
        photoId: null,
      },
    ]);
  };

  const handleBatchPhotosSelect = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setProcessingPhotos(true);
    const newPhotos: TrayPhoto[] = [];

    for (let i = 0; i < files.length; i++) {
      try {
        const blob = await cropToSquareBlob(files[i], 800);
        newPhotos.push({
          id: `photo-${Date.now()}-${i}-${Math.random()}`,
          name: files[i].name,
          previewUrl: URL.createObjectURL(blob),
          blob,
        });
      } catch {
        // Skip unreadable image
      }
    }

    setPhotoTray((prev) => [...prev, ...newPhotos]);
    setProcessingPhotos(false);
    notify(`Loaded ${newPhotos.length} square (1:1) photos into tray.`);
    e.target.value = '';
  };

  const updateRow = (localId: string, patch: Partial<BulkRow>) => {
    setRows((prev) =>
      prev.map((r) => (r.localId === localId ? { ...r, ...patch } : r))
    );
  };

  const removeRow = (localId: string) => {
    setRows((prev) => prev.filter((r) => r.localId !== localId));
  };

  const handleAssignPhotoToRow = (localId: string) => {
    if (!selectedPhotoId) return;
    updateRow(localId, { photoId: selectedPhotoId });
    setSelectedPhotoId(null);
  };

  const handleSaveAll = async () => {
    if (!supabase) return;
    if (rows.length === 0) {
      notify('Error: Add or import at least one dish first.');
      return;
    }

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const parsedVars = parseVariants(r.variants);
      if (
        !r.name.trim() ||
        !r.category.trim() ||
        (Number(r.price) <= 0 && !parsedVars)
      ) {
        notify(
          `Error: Row ${i + 1} needs a Dish Name, Category, and Price (or Sizes).`
        );
        return;
      }
    }

    setSavingAll(true);

    try {
      const catMap: Record<string, string> = {};
      categories.forEach((c) => {
        catMap[c.name.trim().toLowerCase()] = c.id;
      });

      const missingCatNames = Array.from(
        new Set(
          rows
            .map((r) => r.category.trim())
            .filter((name) => !catMap[name.toLowerCase()])
        )
      );

      if (missingCatNames.length > 0) {
        setProgressText(`Creating ${missingCatNames.length} new categories...`);
        const newCatsPayload = missingCatNames.map((name, idx) => ({
          name,
          discount_percent: 0,
          sort_order: categories.length + idx + 1,
          is_active: true,
        }));

        const { data: createdCats, error: catErr } = await supabase
          .from('categories')
          .insert(newCatsPayload)
          .select('*');

        if (catErr) {
          notify(`Category error: ${catErr.message}`);
          setSavingAll(false);
          setProgressText('');
          return;
        }

        createdCats?.forEach((c) => {
          catMap[c.name.trim().toLowerCase()] = c.id;
        });
      }

      const assignedPhotoIds = Array.from(
        new Set(rows.map((r) => r.photoId).filter(Boolean) as string[])
      );
      const uploadedUrlMap: Record<string, string> = {};

      for (let i = 0; i < assignedPhotoIds.length; i++) {
        const pid = assignedPhotoIds[i];
        const trayItem = photoTray.find((p) => p.id === pid);
        if (!trayItem) continue;

        setProgressText(
          `Uploading photo ${i + 1} of ${assignedPhotoIds.length}...`
        );
        const fileName = `bulk-${Date.now()}-${i}.jpg`;

        const { error: uploadErr } = await supabase.storage
          .from('menu-images')
          .upload(fileName, trayItem.blob, {
            contentType: 'image/jpeg',
            upsert: false,
          });

        if (uploadErr) {
          notify(`Upload error: ${uploadErr.message}`);
          setSavingAll(false);
          setProgressText('');
          return;
        }

        const { data } = supabase.storage
          .from('menu-images')
          .getPublicUrl(fileName);
        uploadedUrlMap[pid] = data.publicUrl;
      }

      setProgressText(`Saving ${rows.length} dishes...`);
      const menuPayload = rows.map((r) => {
        const parsedVariants = parseVariants(r.variants);
        const origPrice = parsedVariants
          ? Math.min(...parsedVariants.map((v) => v.price))
          : Number(r.price);
        const discPrice =
          !parsedVariants && r.discount_price && Number(r.discount_price) > 0
            ? Number(r.discount_price)
            : null;

        return {
          name: r.name.trim(),
          category_id: catMap[r.category.trim().toLowerCase()] || null,
          price: origPrice,
          discount_price: discPrice,
          variants: parsedVariants,
          description: r.description.trim() || null,
          image_url: r.photoId ? uploadedUrlMap[r.photoId] || null : null,
          is_deal: r.is_deal,
          is_instant_available: r.is_instant_available,
          is_available: true,
        };
      });

      const { error: insertErr } = await supabase
        .from('menu_items')
        .insert(menuPayload);

      if (insertErr) {
        notify(`Save error: ${insertErr.message}`);
        setSavingAll(false);
        setProgressText('');
        return;
      }

      photoTray.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setRows([]);
      setPhotoTray([]);
      setSelectedPhotoId(null);
      setProgressText('');
      notify(`${menuPayload.length} dishes added in bulk!`);
      await onSuccess();
    } finally {
      setSavingAll(false);
    }
  };

  const usedPhotoIds = new Set(rows.map((r) => r.photoId).filter(Boolean));

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-lg border border-[#1f140e]/15 p-4 space-y-3 shadow-sm">
        <h2 className="font-display text-xl uppercase text-[#c40c18]">
          Bulk Import Menu (CSV + 1:1 Photos)
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="rounded-md border border-[#1f140e]/25 bg-[#fef2dc] px-3 py-2 text-xs font-bold uppercase text-[#1f140e]"
          >
            1. Download CSV Template
          </button>

          <label className="rounded-md border border-[#c40c18] bg-white px-3 py-2 text-xs font-bold uppercase text-[#c40c18] text-center cursor-pointer">
            2. Import Filled CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvUpload}
              className="hidden"
            />
          </label>

          <label className="rounded-md bg-[#ffbd59] px-3 py-2 text-xs font-bold uppercase text-[#1f140e] text-center cursor-pointer">
            {processingPhotos
              ? 'Cropping Photos...'
              : '3. Select All Food Photos'}
            <input
              type="file"
              multiple
              accept="image/*"
              onChange={handleBatchPhotosSelect}
              disabled={processingPhotos}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={handleAddBlankRow}
            className="rounded-md border border-[#1f140e]/25 bg-white px-3 py-2 text-xs font-bold uppercase text-[#1f140e]"
          >
            + Add Blank Row
          </button>
        </div>
      </div>

      {photoTray.length > 0 && (
        <div className="bg-white rounded-lg border border-[#1f140e]/15 p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg uppercase text-[#1f140e]">
              1:1 Photo Tray ({photoTray.length})
            </h3>
            <p className="text-xs text-[#c40c18] font-semibold">
              {selectedPhotoId
                ? 'Now tap a dish photo box below to assign!'
                : 'Tap any photo, then tap the matching dish below'}
            </p>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
            {photoTray.map((photo) => {
              const isSelected = selectedPhotoId === photo.id;
              const isUsed = usedPhotoIds.has(photo.id);

              return (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() =>
                    setSelectedPhotoId(isSelected ? null : photo.id)
                  }
                  className={`relative aspect-square rounded-md overflow-hidden border-2 ${
                    isSelected
                      ? 'border-[#c40c18] ring-2 ring-[#c40c18]/40'
                      : 'border-[#1f140e]/15'
                  }`}
                >
                  <img
                    src={photo.previewUrl}
                    alt={photo.name}
                    className="w-full h-full object-cover"
                  />
                  {isUsed && (
                    <span className="absolute bottom-1 right-1 bg-emerald-600 text-white text-[9px] font-bold px-1 rounded uppercase">
                      Used
                    </span>
                  )}
                  {isSelected && (
                    <span className="absolute top-1 left-1 bg-[#c40c18] text-white text-[9px] font-bold px-1 rounded uppercase">
                      Picked
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {rows.length > 0 && (
        <div className="space-y-2.5">
          {rows.map((row, idx) => {
            const assignedPhoto = photoTray.find((p) => p.id === row.photoId);

            return (
              <div
                key={row.localId}
                className="bg-white rounded-lg border border-[#1f140e]/15 p-3 space-y-2.5 shadow-sm"
              >
                <div className="flex items-start gap-3">
                  <div className="shrink-0 flex flex-col items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleAssignPhotoToRow(row.localId)}
                      className={`w-16 h-16 aspect-square rounded-md overflow-hidden border-2 flex items-center justify-center text-[10px] font-bold uppercase text-center p-1 ${
                        selectedPhotoId
                          ? 'border-[#c40c18] border-dashed bg-[#c40c18]/10 text-[#c40c18]'
                          : 'border-[#1f140e]/20 bg-[#fef2dc] text-[#1f140e]/50'
                      }`}
                    >
                      {assignedPhoto ? (
                        <img
                          src={assignedPhoto.previewUrl}
                          alt={row.name || 'Dish'}
                          className="w-full h-full object-cover"
                        />
                      ) : selectedPhotoId ? (
                        'Tap to Assign'
                      ) : (
                        'No Photo'
                      )}
                    </button>

                    {assignedPhoto && (
                      <button
                        type="button"
                        onClick={() =>
                          updateRow(row.localId, { photoId: null })
                        }
                        className="text-[10px] font-bold uppercase text-[#c40c18]"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      placeholder={`#${idx + 1} Dish Name`}
                      value={row.name}
                      onChange={(e) =>
                        updateRow(row.localId, { name: e.target.value })
                      }
                      className="rounded border border-[#1f140e]/20 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Category"
                      value={row.category}
                      onChange={(e) =>
                        updateRow(row.localId, { category: e.target.value })
                      }
                      className="rounded border border-[#1f140e]/20 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      placeholder="Price (Rs.)"
                      value={row.price}
                      onChange={(e) =>
                        updateRow(row.localId, { price: e.target.value })
                      }
                      className="rounded border border-[#1f140e]/20 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      placeholder="Discount Price"
                      value={row.discount_price}
                      onChange={(e) =>
                        updateRow(row.localId, {
                          discount_price: e.target.value,
                        })
                      }
                      className="rounded border border-[#1f140e]/20 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Description (optional)"
                    value={row.description}
                    onChange={(e) =>
                      updateRow(row.localId, { description: e.target.value })
                    }
                    className="rounded border border-[#1f140e]/20 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Sizes (Opt: Half KG:950 | Full KG:1800)"
                    value={row.variants}
                    onChange={(e) =>
                      updateRow(row.localId, { variants: e.target.value })
                    }
                    className="rounded border border-[#1f140e]/20 px-2.5 py-1.5 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-3 text-xs font-semibold pt-1">
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={row.is_deal}
                      onChange={(e) =>
                        updateRow(row.localId, { is_deal: e.target.checked })
                      }
                    />
                    Deal
                  </label>
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={row.is_instant_available}
                      onChange={(e) =>
                        updateRow(row.localId, {
                          is_instant_available: e.target.checked,
                        })
                      }
                    />
                    1-Hr
                  </label>
                  <button
                    type="button"
                    onClick={() => removeRow(row.localId)}
                    className="text-[#c40c18] font-bold uppercase text-[11px]"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleSaveAll}
            disabled={savingAll}
            className="w-full rounded-md bg-[#c40c18] text-[#fef2dc] font-display text-xl uppercase py-3 disabled:opacity-50"
          >
            {savingAll
              ? progressText || 'Saving All Dishes...'
              : `Save All ${rows.length} Dishes`}
          </button>
        </div>
      )}
    </div>
  );
}