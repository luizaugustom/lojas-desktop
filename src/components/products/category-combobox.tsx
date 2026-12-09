'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { productApi } from '@/lib/api-endpoints';
import { handleApiError } from '@/lib/handleApiError';
import type { ProductCategoryItem } from './categories-management-modal';

interface CategoryComboboxProps {
  value?: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  companyId?: string;
  id?: string;
}

export function CategoryCombobox({
  value = '',
  onChange,
  disabled,
  companyId,
  id = 'category',
}: CategoryComboboxProps) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const params = companyId ? { companyId } : undefined;

  const { data: categories = [] } = useQuery({
    queryKey: ['product-categories', companyId ?? null],
    queryFn: async () => {
      const response = await productApi.categories(params);
      const list = Array.isArray(response.data) ? response.data : response.data?.data ?? [];
      return list as ProductCategoryItem[];
    },
  });

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const term = value.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!term) return categories.slice(0, 8);
    return categories
      .filter((c) => c.name.toLowerCase().includes(term))
      .slice(0, 8);
  }, [categories, term]);

  const exactMatch = categories.some(
    (c) => c.name.trim().toLowerCase() === term && term.length > 0,
  );
  const showCreate = term.length > 0 && !exactMatch;

  const handleCreate = async () => {
    const name = value.trim();
    if (!name) return;
    setCreating(true);
    try {
      await productApi.createCategory({ name }, params);
      toast.success('Categoria criada');
      await queryClient.invalidateQueries({ queryKey: ['product-categories'] });
      onChange(name);
      setOpen(false);
    } catch (error) {
      handleApiError(error);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <Input
        id={id}
        value={value}
        disabled={disabled}
        autoComplete="off"
        placeholder="Buscar ou digitar categoria..."
        className="text-foreground"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && (filtered.length > 0 || showCreate) && (
        <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover p-1 shadow-md">
          {filtered.map((category) => (
            <button
              key={category.id}
              type="button"
              className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(category.name);
                setOpen(false);
              }}
            >
              {category.name}
            </button>
          ))}
          {showCreate && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-0.5 h-8 w-full justify-start gap-1.5 text-xs"
              disabled={creating || disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void handleCreate()}
            >
              <Plus className="h-3.5 w-3.5" />
              Criar &quot;{value.trim()}&quot;
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
