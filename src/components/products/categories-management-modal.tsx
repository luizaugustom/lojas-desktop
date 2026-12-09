'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { productApi } from '@/lib/api-endpoints';
import { handleApiError } from '@/lib/handleApiError';

export interface ProductCategoryItem {
  id: string;
  name: string;
}

interface CategoriesManagementModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId?: string;
}

export function CategoriesManagementModal({
  open,
  onOpenChange,
  companyId,
}: CategoriesManagementModalProps) {
  const queryClient = useQueryClient();
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');

  const params = companyId ? { companyId } : undefined;

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['product-categories', companyId ?? null],
    queryFn: async () => {
      const response = await productApi.categories(params);
      const list = Array.isArray(response.data) ? response.data : response.data?.data ?? [];
      return list as ProductCategoryItem[];
    },
    enabled: open,
  });

  useEffect(() => {
    if (!open) {
      setNewName('');
      setEditingId(null);
      setEditingName('');
      setSearch('');
    }
  }, [open]);

  const categories = useMemo(() => {
    const list = data ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return list;
    return list.filter((c) => c.name.toLowerCase().includes(term));
  }, [data, search]);

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['product-categories'] });
    await queryClient.invalidateQueries({ queryKey: ['products'] });
    await refetch();
  };

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) {
      toast.error('Informe o nome da categoria');
      return;
    }
    setSaving(true);
    try {
      await productApi.createCategory({ name }, params);
      toast.success('Categoria criada');
      setNewName('');
      await invalidate();
    } catch (error) {
      handleApiError(error);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    const name = editingName.trim();
    if (!name) {
      toast.error('Informe o nome da categoria');
      return;
    }
    setSaving(true);
    try {
      await productApi.updateCategory(editingId, { name }, params);
      toast.success('Categoria atualizada');
      setEditingId(null);
      setEditingName('');
      await invalidate();
    } catch (error) {
      handleApiError(error);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (category: ProductCategoryItem) => {
    if (!confirm(`Excluir a categoria "${category.name}"? Os produtos vinculados ficarão sem categoria.`)) {
      return;
    }
    setSaving(true);
    try {
      await productApi.deleteCategory(category.id, params);
      toast.success('Categoria excluída');
      await invalidate();
    } catch (error) {
      handleApiError(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Categorias</DialogTitle>
          <DialogDescription>
            Crie, renomeie ou exclua categorias de produtos.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex gap-2">
            <Input
              placeholder="Nova categoria"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              disabled={saving}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleCreate();
                }
              }}
            />
            <Button type="button" onClick={() => void handleCreate()} disabled={saving || !newName.trim()}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>

          <Input
            placeholder="Filtrar..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            disabled={saving}
          />

          <div className="max-h-72 space-y-1 overflow-y-auto rounded-md border p-1">
            {isLoading ? (
              <p className="p-3 text-sm text-muted-foreground">Carregando...</p>
            ) : categories.length === 0 ? (
              <p className="p-3 text-sm text-muted-foreground">Nenhuma categoria encontrada.</p>
            ) : (
              categories.map((category) => (
                <div
                  key={category.id}
                  className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted/60"
                >
                  {editingId === category.id ? (
                    <>
                      <Input
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        disabled={saving}
                        className="h-8"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSaveEdit();
                          }
                          if (e.key === 'Escape') {
                            setEditingId(null);
                            setEditingName('');
                          }
                        }}
                      />
                      <Button type="button" size="sm" onClick={() => void handleSaveEdit()} disabled={saving}>
                        Salvar
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={() => {
                          setEditingId(null);
                          setEditingName('');
                        }}
                        disabled={saving}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 truncate text-sm">{category.name}</span>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={() => {
                          setEditingId(category.id);
                          setEditingName(category.name);
                        }}
                        disabled={saving}
                        title="Editar"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive"
                        onClick={() => void handleDelete(category)}
                        disabled={saving}
                        title="Excluir"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default CategoriesManagementModal;
