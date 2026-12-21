import { createContext, useContext, useEffect, useState, ReactNode, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authLogin, authLogout, getAccessToken, getAccessTokenAsync, setAccessToken, api, type DeviceInfo } from '../lib/apiClient';
import toast from 'react-hot-toast';
import type { User } from '../types';
import { getComputerId, detectAllDevices } from '../lib/device-detection';
import { scaleApi } from '../lib/api-endpoints';
import { logger } from '@/lib/logger';
import { getApiErrorMessage } from '@/lib/user-facing-error';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (login: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  isAuthenticated: boolean;
  api: typeof api;
  updateUser: (partial: Partial<User>) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();
  const userRef = useRef<User | null>(null);
  userRef.current = user;

  useEffect(() => {
    // Listener para logout automático (login em outro dispositivo)
    const handleAutoLogout = (event: CustomEvent) => {
      const hadUser = !!userRef.current;
      setAccessToken(null);
      setUser(null);
      queryClient.clear();
      if (!hadUser) return;
      if (event.detail?.reason === 'login-em-outro-dispositivo') {
        toast.error('Você foi desconectado porque fez login em outro dispositivo');
      } else {
        toast.error('Sessão expirada. Faça login novamente.');
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('auth:auto-logout', handleAutoLogout as EventListener);
    }

    // Hidratar token do armazenamento seguro (Electron) ou localStorage (migração) e recuperar sessão
    const init = async () => {
      const token = await getAccessTokenAsync();
      if (token) {
        setAccessToken(token);
        try {
          const { data } = await api.get<{ role: string; id: string; login: string; name?: string; companyId?: string; companyIds?: string[] }>('/auth/profile');
          if (data) {
            const roleMap: Record<string, string> = {
              admin: 'admin',
              company: 'empresa',
              seller: 'vendedor',
              manager: 'gestor',
            };
            const role = (roleMap[data.role] || data.role) as User['role'];
            // Empresa: companyId = próprio id (mesmo mapeamento do login)
            const companyId =
              data.companyId ??
              (role === 'empresa' || data.role === 'company' ? data.id : undefined);
            setUser({
              ...data,
              name: data.name ?? data.login,
              role,
              companyId,
            });
          }
        } catch {
          setAccessToken(null);
          setUser(null);
        }
      }
      setLoading(false);
    };
    init();

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('auth:auto-logout', handleAutoLogout as EventListener);
      }
    };
  }, []);

  // Função para detectar e registrar dispositivos do computador
  const detectAndRegisterDevices = useCallback(async () => {
    try {
      const computerId = getComputerId();
      logger.log('[AuthContext] Detectando dispositivos para computador:', computerId);

      // Detecta todos os dispositivos disponíveis
      const { printers, scales } = await detectAllDevices();

      // Registra impressoras no backend - funcionalidade removida
      // Configuração de impressoras foi removida do sistema
      if (printers.length > 0) {
        logger.log(`[AuthContext] ${printers.length} impressora(s) detectada(s), mas registro removido`);
      }

      // Registra balanças no backend
      if (scales.length > 0) {
        try {
          await scaleApi.registerDevices({ computerId, scales });
          logger.log(`[AuthContext] ${scales.length} balança(s) registrada(s)`);
        } catch (error) {
          console.error('[AuthContext] Erro ao registrar balanças:', error);
        }
      }

      if (printers.length === 0 && scales.length === 0) {
        logger.log('[AuthContext] Nenhum dispositivo detectado automaticamente. O usuário pode selecionar manualmente.');
      }
    } catch (error) {
      console.error('[AuthContext] Erro ao detectar dispositivos:', error);
    }
  }, []);

  const login = async (loginStr: string, password: string) => {
    try {
      // Obter informações do dispositivo
      const computerId = getComputerId();
      const deviceInfo: DeviceInfo = {
        deviceId: computerId,
        deviceName: 'Desktop App',
      };

      const data = await authLogin(loginStr, password, deviceInfo);
      setAccessToken(data.access_token);
      
      // Normalizar role da API para o frontend (igual ao frontend)
      let normalizedRole = data.user?.role;
      if (normalizedRole) {
        const roleMap: Record<string, string> = {
          'admin': 'admin',
          'company': 'empresa',
          'seller': 'vendedor',
          'manager': 'gestor',
        };
        normalizedRole = roleMap[normalizedRole] || normalizedRole;
      }

      const normalizedUser = {
        ...data.user,
        role: normalizedRole,
        companyIds: data.user?.companyIds,
        companyId:
          data.user?.companyId ??
          (normalizedRole === 'empresa' ? data.user?.id : data.user?.companyId),
      };
      
      setUser(normalizedUser);
      toast.success('Login realizado com sucesso!');
      
      // Detectar e registrar dispositivos do computador após login bem-sucedido
      try {
        await detectAndRegisterDevices();
      } catch (deviceError) {
        console.error('[AuthContext.login] Erro ao detectar dispositivos:', deviceError);
        // Não bloqueia o login se houver erro na detecção de dispositivos
      }
    } catch (error: any) {
      const message = getApiErrorMessage(error, 'Erro ao fazer login');
      toast.error(message);
      throw error;
    }
  };

  const logout = async () => {
    try {
      await authLogout();
    } catch (error) {
      console.error('Erro ao fazer logout:', error);
    } finally {
      setAccessToken(null);
      setUser(null);
      // Limpa cache do React Query para evitar dados de outro usuário
      queryClient.clear();
      toast.success('Logout realizado com sucesso!');
    }
  };

  const updateUser = useCallback((partial: Partial<User>) => {
    setUser((prev) => (prev ? { ...prev, ...partial } : prev));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        logout,
        isAuthenticated: !!user,
        api,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

