import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { useAuth } from '../../hooks/useAuth';
import { handleApiError } from '../../lib/handleApiError';
import { customerSchema } from '../../lib/validations';
import { customerApi } from '../../lib/api-endpoints';
import { formatCPFCNPJ } from '../../lib/utils';
import type { Customer, CreateCustomerDto } from '../../types';

interface CustomerDialogProps {
  open: boolean;
  onClose: () => void;
  customer?: Customer | null;
}

function mapCustomerToForm(c: any, fallbackCpfCnpj?: string): CreateCustomerDto {
  return {
    name: c.name || '',
    email: c.email || '',
    phone: c.phone || '',
    cpfCnpj: formatCPFCNPJ(c.cpfCnpj || fallbackCpfCnpj || ''),
    stateRegistration: c.stateRegistration || '',
    street: c.street || c.address?.street || '',
    number: c.number || c.address?.number || '',
    complement: c.complement || c.address?.complement || '',
    district: c.district || c.address?.neighborhood || '',
    city: c.city || c.address?.city || '',
    state: c.state || c.address?.state || '',
    zipCode: c.zipCode || c.address?.zipCode || '',
  };
}

function formatZipCode(value: string) {
  const numbers = value.replace(/\D/g, '').slice(0, 8);
  if (numbers.length <= 5) return numbers;
  return `${numbers.slice(0, 5)}-${numbers.slice(5)}`;
}

function formatPhone(value: string) {
  const numbers = value.replace(/\D/g, '').slice(0, 11);
  if (numbers.length <= 2) return numbers;
  if (numbers.length <= 6) return `(${numbers.slice(0, 2)}) ${numbers.slice(2)}`;
  return `(${numbers.slice(0, 2)}) ${numbers.slice(2, 7)}-${numbers.slice(7)}`;
}

async function fetchCnpjFromBrasilApi(cnpjDigits: string) {
  const response = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpjDigits}`);
  if (!response.ok) {
    throw new Error('CNPJ não encontrado na Receita');
  }
  return response.json();
}

export function CustomerDialog({ open, onClose, customer }: CustomerDialogProps) {
  const [loading, setLoading] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [foundCustomerId, setFoundCustomerId] = useState<string | null>(null);
  const lookupRef = useRef(0);
  const isEditing = !!customer || !!foundCustomerId;
  const editingId = customer?.id || foundCustomerId || null;
  const { api } = useAuth();

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
    getValues,
    watch,
  } = useForm<CreateCustomerDto>({
    resolver: zodResolver(customerSchema),
  });

  const cpfCnpjValue = watch('cpfCnpj');

  useEffect(() => {
    if (!open) {
      setFoundCustomerId(null);
      setLookupLoading(false);
      return;
    }

    if (customer) {
      setFoundCustomerId(null);
      reset(mapCustomerToForm(customer));
    } else {
      setFoundCustomerId(null);
      reset({
        name: '',
        email: '',
        phone: '',
        cpfCnpj: '',
        stateRegistration: '',
        street: '',
        number: '',
        complement: '',
        district: '',
        city: '',
        state: '',
        zipCode: '',
      });
    }
  }, [customer, open, reset]);

  useEffect(() => {
    if (!open || customer) return;

    const digits = (cpfCnpjValue || '').replace(/\D/g, '');
    if (digits.length !== 11 && digits.length !== 14) {
      setFoundCustomerId(null);
      return;
    }

    const currentLookup = ++lookupRef.current;
    const timer = setTimeout(async () => {
      setLookupLoading(true);
      try {
        const { data } = await customerApi.byCpfCnpj(digits);
        if (currentLookup !== lookupRef.current) return;

        const formData = mapCustomerToForm(data, digits);
        reset({
          ...getValues(),
          ...formData,
          cpfCnpj: formatCPFCNPJ(digits),
        });
        setFoundCustomerId(data.id);
        toast.success('Cliente encontrado — dados preenchidos');
      } catch (error: any) {
        if (currentLookup !== lookupRef.current) return;
        setFoundCustomerId(null);

        const status = error?.response?.status;
        if (status && status !== 404) {
          handleApiError(error, { showToast: false });
        }

        if (digits.length === 14) {
          try {
            const cnpjData = await fetchCnpjFromBrasilApi(digits);
            if (currentLookup !== lookupRef.current) return;

            const phoneRaw = `${cnpjData.ddd_telefone_1 || ''}`.replace(/\D/g, '');
            const streetType = cnpjData.descricao_tipo_de_logradouro
              ? `${cnpjData.descricao_tipo_de_logradouro} `
              : '';
            reset({
              ...getValues(),
              cpfCnpj: formatCPFCNPJ(digits),
              name: cnpjData.razao_social || cnpjData.nome_fantasia || getValues('name') || '',
              email: cnpjData.email || getValues('email') || '',
              phone: phoneRaw ? formatPhone(phoneRaw) : getValues('phone') || '',
              stateRegistration: '',
              street: `${streetType}${cnpjData.logradouro || ''}`.trim() || getValues('street') || '',
              number: cnpjData.numero || getValues('number') || '',
              complement: cnpjData.complemento || getValues('complement') || '',
              district: cnpjData.bairro || getValues('district') || '',
              city: cnpjData.municipio || getValues('city') || '',
              state: cnpjData.uf || getValues('state') || '',
              zipCode: cnpjData.cep ? formatZipCode(String(cnpjData.cep)) : getValues('zipCode') || '',
            });
            toast.success('Dados do CNPJ preenchidos automaticamente');
          } catch {
            // Silencioso: usuário preenche manualmente
          }
        }
      } finally {
        if (currentLookup === lookupRef.current) {
          setLookupLoading(false);
        }
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [cpfCnpjValue, open, customer, reset, getValues]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.target.value = formatPhone(e.target.value);
  };

  const handleCpfCnpjChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 14);
    e.target.value = formatCPFCNPJ(digits);
  };

  const handleZipCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.target.value = formatZipCode(e.target.value);
  };

  const onSubmit = async (data: CreateCustomerDto) => {
    setLoading(true);
    try {
      const ieRaw = data.stateRegistration?.trim() || '';
      const stateRegistration =
        ieRaw.toUpperCase() === 'ISENTO' ? 'ISENTO' : ieRaw;
      const indIEDest: 1 | 2 | 9 = !stateRegistration
        ? 9
        : stateRegistration === 'ISENTO'
          ? 2
          : 1;

      const customerData: CreateCustomerDto = {
        ...data,
        stateRegistration,
        indIEDest,
      };

      if (isEditing && editingId) {
        try {
          await api.patch(`/customer/${editingId}`, customerData);
          toast.success('Cliente atualizado com sucesso!');
          onClose();
        } catch (error: any) {
          if (error.response?.status === 400 && (error.response?.data?.message?.includes('uuid is expected') || error.response?.data?.message?.includes('identificador válido'))) {
            toast.error('Operação não disponível: o sistema espera identificadores válidos para esta operação');
          } else {
            handleApiError(error);
          }
        }
      } else {
        await api.post('/customer', customerData);
        toast.success('Cliente criado com sucesso!');
        onClose();
      }
    } catch (error) {
      handleApiError(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto bg-card border-border">
        <DialogHeader>
          <DialogTitle className="text-foreground">{isEditing ? 'Editar Cliente' : 'Novo Cliente'}</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {isEditing
              ? 'Atualize as informações do cliente'
              : 'Informe o CPF/CNPJ para buscar e preencher os dados automaticamente'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-2">
              <Label htmlFor="cpfCnpj" className="text-foreground">
                CPF/CNPJ
              </Label>
              <div className="relative">
                <Input
                  id="cpfCnpj"
                  placeholder="000.000.000-00 ou 00.000.000/0000-00"
                  maxLength={18}
                  {...register('cpfCnpj')}
                  onChange={(e) => {
                    handleCpfCnpjChange(e);
                    register('cpfCnpj').onChange(e);
                  }}
                  disabled={loading || !!customer}
                  className="text-foreground pr-9"
                  autoFocus={!customer}
                />
                {lookupLoading && (
                  <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
                )}
              </div>
              {errors.cpfCnpj && <p className="text-sm text-destructive">{errors.cpfCnpj.message}</p>}
              {!customer && (
                <p className="text-xs text-muted-foreground">
                  Ao completar CPF ou CNPJ, buscamos o cliente cadastrado (e dados do CNPJ na Receita).
                </p>
              )}
            </div>

            <div className="col-span-2 space-y-2">
              <Label htmlFor="name" className="text-foreground">
                Nome *
              </Label>
              <Input id="name" {...register('name')} disabled={loading} className="text-foreground" />
              {errors.name && <p className="text-sm text-destructive">{errors.name.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="email" className="text-foreground">
                Email
              </Label>
              <Input id="email" type="email" {...register('email')} disabled={loading} className="text-foreground" />
              {errors.email && <p className="text-sm text-destructive">{errors.email.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone" className="text-foreground">
                Telefone
              </Label>
              <Input
                id="phone"
                placeholder="(XX) XXXXX-XXXX"
                maxLength={15}
                {...register('phone')}
                onChange={(e) => {
                  handlePhoneChange(e);
                  register('phone').onChange(e);
                }}
                disabled={loading}
                className="text-foreground"
              />
              {errors.phone && <p className="text-sm text-destructive">{errors.phone.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="stateRegistration" className="text-foreground">
                Inscrição Estadual
              </Label>
              <Input
                id="stateRegistration"
                placeholder="Número da IE ou ISENTO"
                maxLength={20}
                {...register('stateRegistration')}
                disabled={loading}
                className="text-foreground"
                onChange={(e) => {
                  e.target.value = e.target.value.toUpperCase();
                  register('stateRegistration').onChange(e);
                }}
              />
              <p className="text-xs text-muted-foreground">
                Usada na NF-e. Deixe vazio se não contribuinte; informe ISENTO se isento.
              </p>
              {errors.stateRegistration && (
                <p className="text-sm text-destructive">{errors.stateRegistration.message}</p>
              )}
            </div>

            <div className="col-span-2 mt-6">
              <h3 className="text-lg font-medium text-foreground mb-4">Endereço</h3>
              <p className="text-sm text-muted-foreground mb-2">
                Para emissão de boletos e NF-e, é necessário CPF/CNPJ e endereço completo (logradouro, número, bairro, cidade, estado, CEP).
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="zipCode" className="text-foreground">
                CEP
              </Label>
              <Input
                id="zipCode"
                placeholder="XXXXX-XXX"
                maxLength={9}
                {...register('zipCode')}
                onChange={(e) => {
                  handleZipCodeChange(e);
                  register('zipCode').onChange(e);
                }}
                disabled={loading}
                className="text-foreground"
              />
              {errors.zipCode && <p className="text-sm text-destructive">{errors.zipCode.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="state" className="text-foreground">
                Estado
              </Label>
              <Input id="state" placeholder="Ex: SP" maxLength={2} {...register('state')} disabled={loading} className="text-foreground" />
              {errors.state && <p className="text-sm text-destructive">{errors.state.message}</p>}
            </div>

            <div className="col-span-2 space-y-2">
              <Label htmlFor="city" className="text-foreground">
                Cidade
              </Label>
              <Input id="city" {...register('city')} disabled={loading} className="text-foreground" />
              {errors.city && <p className="text-sm text-destructive">{errors.city.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="street" className="text-foreground">
                Rua
              </Label>
              <Input id="street" {...register('street')} disabled={loading} className="text-foreground" />
              {errors.street && <p className="text-sm text-destructive">{errors.street.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="number" className="text-foreground">
                Número
              </Label>
              <Input id="number" {...register('number')} disabled={loading} className="text-foreground" />
              {errors.number && <p className="text-sm text-destructive">{errors.number.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="district" className="text-foreground">
                Bairro
              </Label>
              <Input
                id="district"
                placeholder="Centro"
                {...register('district')}
                disabled={loading}
                className="text-foreground"
              />
              {errors.district && <p className="text-sm text-destructive">{errors.district.message}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="complement" className="text-foreground">
                Complemento
              </Label>
              <Input id="complement" {...register('complement')} disabled={loading} className="text-foreground" />
              {errors.complement && <p className="text-sm text-destructive">{errors.complement.message}</p>}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={loading} className="text-foreground">
              Cancelar
            </Button>
            <Button type="submit" disabled={loading || lookupLoading}>
              {loading ? 'Salvando...' : isEditing ? 'Atualizar' : 'Criar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
