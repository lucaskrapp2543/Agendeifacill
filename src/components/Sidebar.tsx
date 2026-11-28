import {
  BarChart3,
  Bell,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Crown,
  DollarSign,
  Gift,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  Link,
  ListOrdered,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  MessageSquare,
  Package,
  Receipt,
  Rocket,
  Search,
  Settings,
  Trash2,
  Trophy,
  UserCheck,
  Users,
  X,
  type LucideIcon
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { clearDeviceLocalDataForNewLogin } from '../utils/versionManager';
import { establishmentHasMercadoPago } from '../utils/establishmentPaymentFlags';
import { MODULOS, moduloLigado, moduloQueTravaAba, precoEmReais, type ModuloKey } from '../lib/planoModulos';
import { ModuloOfertaModal } from './ModuloOfertaModal';
import { TopMonthlyWinnerCard, type TopMonthlyWinnerCardData } from './TopMonthlyWinnerCard';

type TabType =
  | 'appointments'
  | 'services'
  | 'settings'
  | 'financial-dashboard'
  | 'expenses'
  | 'clients'
  | 'subscribers'
  | 'products'
  | 'professionals'
  | 'service-categories'
  | 'taxes'
  | 'reserve-client'
  | 'ranking'
  | 'missing-clients'
  | 'draw'
  | 'top10-clientes'
  | 'passo-a-passo'
  | 'fila-espera'
  | 'placa-barbearia'
  | 'reviews'
  | 'client-page'
  | 'indication'
  | 'receber-adiantado'
  | 'whatsapp-reminders'
  | 'support'
  | 'feature-requests';

interface SidebarProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
  onSignOut: () => void;
  unreadNotifications?: number;
  onNotificationsClick?: () => void;
  /** "Fazer pedidos": respostas do suporte ainda não vistas (balão vermelho). */
  unreadFeatureRequestAnswers?: number;
  /** 🏆 Meta Mensal — abre modal informativo (somente leitura, não altera cobrança). */
  onMonthlyGoalClick?: () => void;
  /** Percentual já conquistado no mês. null = ainda carregando ou indisponível. */
  monthlyGoalPercent?: number | null;
  isNotificationsUnlocked?: boolean;
  isDashboardUnlocked?: boolean;
  isSettingsUnlocked?: boolean;
  onDashboardPinModal?: () => void;
  onSettingsPinModal?: (targetTab?: TabType | null) => void;
  establishment?: any;
  onboardingStep?: number; // Controla o progresso do onboarding
  onBlockedItemClick?: () => void; // Callback quando clicar em item bloqueado
  useLightLayout?: boolean; // controla se o layout claro está ativo
  onToggleLayoutTheme?: () => void; // alterna layout claro/escuro
  onReceberAdiantadoClick?: () => void; // Atalho para Mercado Pago
  isReceberAdiantadoOpen?: boolean; // destaca o botão quando modal estiver aberto
  isAppointmentsTutorialRunning?: boolean; // controla destaques e evita auto-open no PWA durante tutorial
  pendingReviewsCount?: number; // quantidade de avaliações pendentes para badge em Avaliações
  pendingSubscribersCount?: number; // quantidade de assinantes não pagos para badge em Meus Assinantes
  topMonthlyWinner?: TopMonthlyWinnerCardData | null;
  closeSignal?: number; // força fechar menu mobile quando o pai precisar
  professionalAccessMode?: 'owner' | 'collaborator' | null;
  isSecretaryModeActive?: boolean; // Modo secretaria: colaborador com poderes vê Menu Admin
  hideToggleButton?: boolean; // oculta o botão de abrir menu no mobile (ex: quando carrossel está no topo)
}

const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  onSignOut,
  unreadNotifications = 0,
  unreadFeatureRequestAnswers = 0,
  onNotificationsClick,
  onMonthlyGoalClick,
  monthlyGoalPercent = null,
  isNotificationsUnlocked = true,
  isDashboardUnlocked = false,
  isSettingsUnlocked = false,
  onDashboardPinModal,
  onSettingsPinModal,
  establishment,
  onboardingStep = 4,
  onBlockedItemClick,
  useLightLayout = false,
  onToggleLayoutTheme,
  onReceberAdiantadoClick,
  isReceberAdiantadoOpen = false,
  isAppointmentsTutorialRunning = false,
  pendingReviewsCount = 0,
  pendingSubscribersCount = 0,
  topMonthlyWinner = null,
  closeSignal = 0,
  professionalAccessMode = null,
  isSecretaryModeActive = false,
  hideToggleButton = false,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [adminMenuSearch, setAdminMenuSearch] = useState(''); // busca dentro de "Ajustes da barbearia"
  const [showPlanUpgradeModal, setShowPlanUpgradeModal] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [showMenuScrollHint, setShowMenuScrollHint] = useState(false);
  const [dismissTopWinnerCard, setDismissTopWinnerCard] = useState(false);
  const [showAdminMenu, setShowAdminMenu] = useState(false);
  const [pendingAdminMenuAfterPin, setPendingAdminMenuAfterPin] = useState(false);
  const [isClearingDeviceCache, setIsClearingDeviceCache] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
  const isLight = useLightLayout;
  const useLegacyMobileMenu = false;

  useEffect(() => {
    setDismissTopWinnerCard(false);
  }, [topMonthlyWinner?.establishmentId]);

  useEffect(() => {
    if (!pendingAdminMenuAfterPin || !isSettingsUnlocked) return;
    setPendingAdminMenuAfterPin(false);
    setShowAdminMenu(true);
  }, [pendingAdminMenuAfterPin, isSettingsUnlocked]);

  useEffect(() => {
    if (isExpanded) return;
    setShowAdminMenu(false);
  }, [isExpanded]);

  const updateMenuScrollHint = () => {
    const navEl = navRef.current;
    if (!navEl || !isMobile || !isExpanded) {
      setShowMenuScrollHint(false);
      return;
    }
    const hasOverflow = navEl.scrollHeight - navEl.clientHeight > 8;
    const isAtBottom = navEl.scrollTop + navEl.clientHeight >= navEl.scrollHeight - 8;
    setShowMenuScrollHint(hasOverflow && !isAtBottom);
  };

  // ✅ Evitar scroll do fundo quando o modal estiver aberto
  useEffect(() => {
    if (!showPlanUpgradeModal) return;
    const prevOverflow = document.body.style.overflow;
    const prevPaddingRight = document.body.style.paddingRight;

    // Evita "pular" layout por causa da scrollbar (desktop)
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`;

    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPaddingRight;
    };
  }, [showPlanUpgradeModal]);

  // ✅ Plano Prata: ativado SOMENTE pelo botão "PRATA" no Admin
  const isPlanoPrataAtivo = Boolean(establishment?.plan_prata_active);
  // Plano novo (sistema + adicionais): adicional desligado trava só a tela dele e mostra o aviso próprio.
  const [avisoModulo, setAvisoModulo] = useState<ModuloKey | null>(null);
  // Adicionais que esta barbearia ainda não tem (aparecem em destaque no topo de "Ajustes da barbearia").
  // No Plano Prata vale a regra antiga (aviso do Diamante), então a lista fica vazia.
  const modulosQueFaltam = isPlanoPrataAtivo ? [] : MODULOS.filter((m) => !moduloLigado(establishment, m.key));

  useEffect(() => {
    const timer = window.setTimeout(updateMenuScrollHint, 120);
    window.addEventListener('resize', updateMenuScrollHint);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', updateMenuScrollHint);
    };
  }, [isMobile, isExpanded, activeTab, pendingReviewsCount, pendingSubscribersCount, unreadNotifications]);

  const openUpgradeModal = () => setShowPlanUpgradeModal(true);
  const closeUpgradeModal = () => setShowPlanUpgradeModal(false);

  const handleClearDeviceCache = async () => {
    if (isClearingDeviceCache) return;

    const confirmed = window.confirm(
      'Limpar cache deste aparelho?\n\n' +
      'Isso apaga sessão, acesso rápido e cache local do app — como se tivesse instalado de novo.\n\n' +
      'Sua conta e barbearias no sistema NÃO são apagadas.\n\n' +
      'Use quando quiser entrar em outra barbearia neste aparelho.'
    );
    if (!confirmed) return;

    setIsClearingDeviceCache(true);
    toast.loading('Limpando cache deste aparelho...', { id: 'clear-device-cache' });

    try {
      await clearDeviceLocalDataForNewLogin();
    } catch (error) {
      console.error('Erro ao limpar cache do aparelho:', error);
      toast.error('Não foi possível limpar o cache. Tente novamente.', { id: 'clear-device-cache' });
      setIsClearingDeviceCache(false);
    }
  };

  const clearDeviceCacheButton = (
    <div className={`${isMobile ? 'mt-6 pt-5' : 'mt-8 pt-5'} border-t ${isLight ? 'border-gray-200' : 'border-white/10'}`}>
      <button
        type="button"
        onClick={handleClearDeviceCache}
        disabled={isClearingDeviceCache}
        className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
          isLight
            ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
            : 'border-red-500/40 bg-red-600/15 text-red-300 hover:bg-red-600/25'
        }`}
        title="Limpar cache neste aparelho"
      >
        <Trash2 className="h-5 w-5 flex-shrink-0" />
        {(isExpanded || isMobile) && (
          <span className="text-sm font-semibold">
            {isClearingDeviceCache ? 'Limpando...' : 'Limpar cache'}
          </span>
        )}
      </button>
      {(isExpanded || isMobile) && (
        <p className={`mt-2 px-1 text-[10px] leading-snug ${isLight ? 'text-gray-500' : 'text-gray-400'}`}>
          Apaga dados locais para entrar em outra barbearia. Sua conta no sistema não é apagada.
        </p>
      )}
    </div>
  );

  const openUpgradeModalMobileSafe = () => {
    setShowPlanUpgradeModal(true);
  };

  // Item travado: no Plano Prata vale o aviso de sempre ("suba para o Diamante");
  // no plano novo, o aviso do adicional que falta.
  const abrirBloqueio = (itemId: string) => {
    const modulo = isPlanoPrataAtivo ? null : moduloQueTravaAba(establishment, itemId);
    if (modulo) {
      setAvisoModulo(modulo);
      return;
    }
    openUpgradeModalMobileSafe();
  };

  // Texto pequeno embaixo do item travado no menu.
  const textoDoBloqueio = (itemId: string) =>
    !isPlanoPrataAtivo && moduloQueTravaAba(establishment, itemId)
      ? 'Adicional não ativado · toque para ativar'
      : 'Recurso do plano Diamante';

  // Aviso do adicional que falta: é uma oferta (imagem, o que faz, preço e um botão só).
  // O cartão fica em ModuloOfertaModal.tsx, o mesmo usado na tela do WhatsApp.
  const avisoModuloModal = <ModuloOfertaModal modulo={avisoModulo} onClose={() => setAvisoModulo(null)} />;

  const redirectUpgradeToDiamanteWhatsapp = () => {
    const phone = '5548991265320';
    const message = 'quero subir meu plano para diamante';
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  // Função para verificar se um item deve estar bloqueado
  const isItemLocked = (itemId: string): boolean => {
    // Suporte precisa ficar disponível mesmo no primeiro acesso.
    if (itemId === 'support' || itemId === 'feature-requests') return false;

    // Se onboarding completo (step >= 4), nada está bloqueado
    if (onboardingStep >= 4) return false;

    // Step 1: Apenas "settings" (Config) e "passo-a-passo" liberados
    if (onboardingStep === 1) {
      return itemId !== 'config' && itemId !== 'passo-a-passo' && itemId !== 'logout';
    }

    // Step 2: "professionals" também liberado
    if (onboardingStep === 2) {
      return itemId !== 'config' && itemId !== 'passo-a-passo' && itemId !== 'professionals' && itemId !== 'logout';
    }

    // Step 3: "service-categories" também liberado
    if (onboardingStep === 3) {
      return itemId !== 'config' && itemId !== 'passo-a-passo' && itemId !== 'professionals' && itemId !== 'service-categories' && itemId !== 'logout';
    }

    return false;
  };

  // Bloqueio APENAS do onboarding (primeiro acesso). Não mistura com Plano Prata.
  // Usado para mostrar a mensagem de "Função bloqueada por configuração".
  const isItemLockedByOnboarding = (itemId: string): boolean => {
    // Suporte precisa ficar disponível mesmo no primeiro acesso.
    if (itemId === 'support' || itemId === 'feature-requests') return false;

    // Se onboarding completo (step >= 4), nada está bloqueado
    if (onboardingStep >= 4) return false;

    // Step 1: Apenas "settings" (Config) e "passo-a-passo" liberados
    if (onboardingStep === 1) {
      return itemId !== 'config' && itemId !== 'passo-a-passo' && itemId !== 'logout';
    }

    // Step 2: "professionals" também liberado
    if (onboardingStep === 2) {
      return itemId !== 'config' && itemId !== 'passo-a-passo' && itemId !== 'professionals' && itemId !== 'logout';
    }

    // Step 3: "service-categories" também liberado
    if (onboardingStep === 3) {
      return itemId !== 'config' && itemId !== 'passo-a-passo' && itemId !== 'professionals' && itemId !== 'service-categories' && itemId !== 'logout';
    }

    return false;
  };

  const isPlanLockedItem = (itemId: string) =>
    (isPlanoPrataAtivo && (itemId === 'subscribers' || itemId === 'products' || itemId === 'fila-espera' || itemId === 'whatsapp-reminders')) ||
    Boolean(moduloQueTravaAba(establishment, itemId));

  // Detectar se está em mobile
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Ao trocar de aba no mobile, recolhe o menu (ex.: popup → Receber adiantado)
  useEffect(() => {
    if (!isMobile) return;
    setIsExpanded(false);
    setShowAdminMenu(false);
  }, [activeTab, isMobile]);

  // No celular, só abre o menu automaticamente na home inicial.
  // Em telas de conteúdo (ex.: Meus Serviços), nunca força abrir de novo.
  useEffect(() => {
    if (!isMobile || !useLegacyMobileMenu) return;
    if (activeTab === 'appointments' && closeSignal === 0) {
      setIsExpanded(true);
      return;
    }
    setIsExpanded(false);
  }, [isMobile, activeTab, closeSignal, useLegacyMobileMenu]);

  useEffect(() => {
    const handleCloseSidebar = () => setIsExpanded(false);
    window.addEventListener('agendei:close-sidebar', handleCloseSidebar);
    return () => window.removeEventListener('agendei:close-sidebar', handleCloseSidebar);
  }, []);

  useEffect(() => {
    if (closeSignal > 0) {
      setIsExpanded(false);
    }
  }, [closeSignal]);

  // Recolher o sidebar quando clicar em um item
  const handleItemClick = (onClick: () => void) => {
    onClick();
    setIsExpanded(false);
  };

  const hasAdminPin =
    Boolean(establishment?.pin_password) &&
    String(establishment?.pin_password || '').trim().length > 0 &&
    String(establishment?.pin_password || '').trim() !== '0000';

  const openAdminMenu = () => {
    if (professionalAccessMode === 'collaborator' && !isSecretaryModeActive) return;
    if (onboardingStep < 4) {
      onBlockedItemClick?.();
      return;
    }

    if (hasAdminPin && !isSettingsUnlocked) {
      setPendingAdminMenuAfterPin(true);
      onSettingsPinModal?.(activeTab);
      return;
    }

    setShowAdminMenu((current) => !current);
  };

  const menuItems = [
    {
      id: 'notifications',
      label: 'Notificações',
      icon: Bell,
      onClick: () => {
        if (isItemLocked('notifications')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(onNotificationsClick || (() => { }));
        }
      },
      isActive: false, // Notificações não é um tab, é um modal
      showBadge: unreadNotifications > 0,
      badgeCount: unreadNotifications,
      disabled: !isNotificationsUnlocked || isItemLocked('notifications')
    },
    {
      id: 'top10-clientes',
      label: 'Top 5',
      icon: Crown,
      onClick: () => handleItemClick(() => onTabChange('top10-clientes')),
      isActive: activeTab === 'top10-clientes',
    },
    {
      // 🏆 Meta Mensal — abre modal informativo (não é aba, igual "notifications")
      id: 'monthly-goal',
      label: 'Meta Mensal',
      icon: Trophy,
      featured: true,
      featuredTone: 'emerald',
      onClick: () => handleItemClick(onMonthlyGoalClick || (() => { })),
      isActive: false,
    },
    {
      id: 'appointments',
      label: 'Meus Agendamentos',
      icon: Calendar,
      onClick: () => {
        if (isItemLocked('appointments')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => onTabChange('appointments'));
        }
      },
      isActive: activeTab === 'appointments',
      disabled: isItemLocked('appointments')
    },
    {
      id: 'client-page',
      label: 'Página de Agendamentos',
      icon: Link,
      onClick: () => {
        if (isItemLocked('client-page')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => onTabChange('client-page'));
        }
      },
      isActive: activeTab === 'client-page',
      disabled: isItemLocked('client-page')
    },
    {
      id: 'admin-menu',
      label: 'Ajustes da barbearia',
      icon: Settings,
      onClick: openAdminMenu,
      isActive: false,
    },
    {
      id: 'subscribers',
      label: 'Meus Assinantes',
      icon: Crown,
      onClick: () => {
        if (isPlanLockedItem('subscribers')) {
          abrirBloqueio('subscribers');
          return;
        }
        if (isItemLocked('subscribers')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => onTabChange('subscribers'));
        }
      },
      isActive: activeTab === 'subscribers',
      disabled: !isPlanLockedItem('subscribers') && isItemLocked('subscribers'),
      lockedByPlan: isPlanLockedItem('subscribers'),
      showBadge: pendingSubscribersCount > 0,
      badgeCount: pendingSubscribersCount > 99 ? '99+' : pendingSubscribersCount,
    },
    {
      id: 'whatsapp-reminders',
      label: 'Lembretes para Clientes',
      icon: MessageCircle,
      featured: true,
      featuredTone: 'sky',
      onClick: () => {
        if (isItemLocked('whatsapp-reminders')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => onTabChange('whatsapp-reminders'));
        }
      },
      isActive: activeTab === 'whatsapp-reminders',
      disabled: isItemLocked('whatsapp-reminders')
    },
    {
      id: 'indication',
      label: '💰 Indique e Ganhe',
      icon: Gift,
      onClick: () => {
        if (isItemLocked('indication')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => onTabChange('indication'));
        }
      },
      isActive: activeTab === 'indication',
      disabled: isItemLocked('indication')
    },
    {
      id: 'clients',
      label: 'Meus Clientes',
      icon: Users,
      featured: true,
      featuredTone: 'sky',
      onClick: () => {
        if (isItemLocked('clients')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => onTabChange('clients'));
        }
      },
      isActive: activeTab === 'clients',
      disabled: isItemLocked('clients')
    },
    {
      id: 'service-categories',
      label: 'Meus serviços',
      icon: Layers,
      featured: true,
      featuredTone: 'violet',
      onClick: () => {
        if (isItemLocked('service-categories')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => onTabChange('service-categories'));
        }
      },
      isActive: activeTab === 'service-categories',
      disabled: isItemLocked('service-categories')
    },
    {
      id: 'products',
      label: 'Meus Produtos',
      icon: Package,
      featured: true,
      featuredTone: 'violet',
      onClick: () => {
        if (isPlanLockedItem('products')) {
          abrirBloqueio('products');
          return;
        }
        if (isItemLocked('products')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => onTabChange('products'));
        }
      },
      isActive: activeTab === 'products',
      disabled: !isPlanLockedItem('products') && isItemLocked('products'),
      lockedByPlan: isPlanLockedItem('products'),
    },
    {
      id: 'professionals',
      label: 'Profissionais',
      icon: UserCheck,
      featured: true,
      featuredTone: 'violet',
      onClick: () => {
        if (isItemLocked('professionals')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => onTabChange('professionals'));
        }
      },
      isActive: activeTab === 'professionals',
      disabled: isItemLocked('professionals')
    },
    {
      id: 'dashboard',
      label: 'Financeiro',
      icon: BarChart3,
      featured: true,
      featuredTone: 'emerald',
      onClick: () => {
        if (isItemLocked('dashboard')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => {
            if (establishment?.pin_password && establishment.pin_password.length > 0 && !isDashboardUnlocked) {
              onDashboardPinModal?.();
            } else {
              onTabChange('financial-dashboard');
            }
          });
        }
      },
      isActive: activeTab === 'financial-dashboard',
      disabled: isItemLocked('dashboard')
    },
    {
      id: 'expenses',
      label: 'Despesas',
      icon: DollarSign,
      onClick: () => {
        if (isItemLocked('expenses')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => onTabChange('expenses'));
        }
      },
      isActive: activeTab === 'expenses',
      disabled: isItemLocked('expenses')
    },
    {
      id: 'taxes',
      label: 'Minhas Taxas',
      icon: Receipt,
      onClick: () => {
        if (isItemLocked('taxes')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => onTabChange('taxes'));
        }
      },
      isActive: activeTab === 'taxes',
      disabled: isItemLocked('taxes')
    },
    {
      id: 'support',
      label: 'Falar com representante',
      icon: MessageSquare,
      onClick: () => {
        if (isItemLocked('support')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => onTabChange('support'));
        }
      },
      isActive: activeTab === 'support',
      disabled: isItemLocked('support')
    },
    {
      id: 'feature-requests',
      label: 'Falar com suporte',
      icon: Lightbulb,
      onClick: () => handleItemClick(() => onTabChange('feature-requests')),
      isActive: activeTab === 'feature-requests',
      showBadge: unreadFeatureRequestAnswers > 0,
      badgeCount: unreadFeatureRequestAnswers > 99 ? '99+' : unreadFeatureRequestAnswers,
      disabled: false
    },
    {
      id: 'passo-a-passo',
      label: 'Como funciona o Sistema',
      icon: Rocket,
      onClick: () => handleItemClick(() => onTabChange('passo-a-passo')),
      isActive: activeTab === 'passo-a-passo',
      disabled: false
    },
    {
      id: 'config',
      label: 'Configurações\\Pagina',
      icon: Settings,
      onClick: () => {
        if (isItemLocked('config')) {
          onBlockedItemClick?.();
        } else {
          handleItemClick(() => {
            if (establishment?.pin_password && establishment.pin_password.length > 0 && !isSettingsUnlocked) {
              onSettingsPinModal?.();
            } else {
              onTabChange('settings');
            }
          });
        }
      },
      isActive: activeTab === 'settings',
      disabled: isItemLocked('config')
    },
    {
      id: 'logout',
      label: 'Sair',
      icon: LogOut,
      onClick: () => handleItemClick(onSignOut),
      isActive: false
    },
    {
      id: 'hours',
      label: 'Horários',
      icon: Clock,
      onClick: () => handleItemClick(() => { }),
      isActive: false,
      disabled: true,
      tooltip: 'Em breve',
      isWhite: true // Flag para aplicar estilo branco
    }
  ];

  const adminMenuItemIds = new Set([
    'whatsapp-reminders',
    'indication',
    'subscribers',
    'clients',
    'service-categories',
    'products',
    'professionals',
    'dashboard',
    'expenses',
    'taxes',
    'config',
  ]);
  const collaboratorAllowedMenuIds = new Set([
    'notifications',
    'appointments',
    'client-page',
    'passo-a-passo',
    'support',
    'logout',
  ]);
  const isCollaboratorView = professionalAccessMode === 'collaborator';
  const canAccessAdminMenu = !isCollaboratorView || isSecretaryModeActive;
  const mainSidebarItemOrder = new Map(
    // 🏆 Meta Mensal fica no menu PRINCIPAL, logo abaixo do Top 5: precisa estar
    // visível para o barbeiro se motivar a vender — escondida ele nem descobre.
    ['notifications', 'top10-clientes', 'monthly-goal', 'appointments', 'client-page', 'admin-menu', 'support', 'feature-requests', 'passo-a-passo', 'logout'].map((id, index) => [id, index])
  );
  const sidebarMenuItems = menuItems
    .filter((item) => !adminMenuItemIds.has(item.id) && mainSidebarItemOrder.has(item.id))
    .filter((item) => {
      if (!isCollaboratorView) return true;
      if (item.id === 'admin-menu') return isSecretaryModeActive;
      return collaboratorAllowedMenuIds.has(item.id);
    })
    .sort((a, b) => (mainSidebarItemOrder.get(a.id) ?? 999) - (mainSidebarItemOrder.get(b.id) ?? 999));
  const isAdminTabActive = canAccessAdminMenu && (
    activeTab === 'receber-adiantado' ||
    activeTab === 'whatsapp-reminders' ||
    activeTab === 'indication' ||
    activeTab === 'subscribers' ||
    activeTab === 'clients' ||
    activeTab === 'service-categories' ||
    activeTab === 'products' ||
    activeTab === 'professionals' ||
    activeTab === 'financial-dashboard' ||
    activeTab === 'expenses' ||
    activeTab === 'taxes' ||
    activeTab === 'settings'
  );

  const openReceberAdiantadoSection = () => {
    if (onReceberAdiantadoClick) {
      onReceberAdiantadoClick();
      return;
    }
    onTabChange('receber-adiantado');
  };

  // Abre "Configurações" e rola até a seção pedida. As seções já têm id no painel
  // (quiz-section-funcionamento, quiz-step-foto...). Usa o MESMO clique do item "config",
  // então senha de 4 dígitos e bloqueios continuam valendo.
  const openSettingsSection = (sectionId: string) => {
    menuItems.find((item) => item.id === 'config')?.onClick();
    setShowAdminMenu(false);
    let tentativas = 0;
    const tentar = () => {
      const alvo = document.getElementById(sectionId);
      if (alvo) {
        alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      tentativas += 1;
      if (tentativas < 40) window.setTimeout(tentar, 250); // até 10s: dá tempo de digitar a senha
    };
    window.setTimeout(tentar, 300);
  };

  const adminShortcutItems: Array<{
    id: string;
    label: string;
    description: string;
    icon: LucideIcon;
    isActive?: boolean;
    featured?: boolean;
    featuredTone?: 'cyan' | 'emerald' | 'sky' | 'violet';
    lockedByPlan?: boolean;
    showBadge?: boolean;
    badgeCount?: number | string;
    onClick: () => void;
  }> = [
    {
      id: 'receber-adiantado',
      // Sem Mercado Pago conectado, o pagamento online cai na conta da plataforma e
      // vira saldo: o item vira "Saques / Pagamentos online".
      label: '💰 Saques / Pagamentos online',
      description: establishmentHasMercadoPago(establishment)
        ? 'Seu cliente escolhe: pagar online ou no local. Menos faltas e dinheiro na conta na hora.'
        : 'Aqui você ajusta como é feito os pagamentos online e efetua seus saques.',
      icon: CreditCard,
      featured: true,
      featuredTone: 'emerald',
      isActive: activeTab === 'receber-adiantado' || isReceberAdiantadoOpen,
      onClick: () => {
        if (onboardingStep < 4) {
          onBlockedItemClick?.();
          return;
        }
        handleItemClick(openReceberAdiantadoSection);
        setShowAdminMenu(false);
      },
    },
    {
      id: 'indication',
      label: '💰 Ganhe Dinheiro',
      description: '3 indicados = sistema grátis. 500 indicados = quase R$4 mil/mês.',
      icon: Gift,
      featured: true,
      featuredTone: 'emerald',
      isActive: activeTab === 'indication',
      onClick: () => {
        if (isItemLocked('indication')) {
          onBlockedItemClick?.();
          return;
        }
        handleItemClick(() => onTabChange('indication'));
        setShowAdminMenu(false);
      },
    },
    {
      id: 'subscribers',
      label: '👑 Meus Assinantes',
      description: 'Gerencie assinantes e planos mensais do seu estabelecimento.',
      icon: Crown,
      featured: true,
      featuredTone: 'sky',
      isActive: activeTab === 'subscribers',
      lockedByPlan: isPlanLockedItem('subscribers'),
      showBadge: pendingSubscribersCount > 0,
      badgeCount: pendingSubscribersCount > 99 ? '99+' : pendingSubscribersCount,
      onClick: () => {
        if (isPlanLockedItem('subscribers')) {
          abrirBloqueio('subscribers');
          return;
        }
        if (isItemLocked('subscribers')) {
          onBlockedItemClick?.();
          return;
        }
        handleItemClick(() => onTabChange('subscribers'));
        setShowAdminMenu(false);
      },
    },
    {
      id: 'client-page',
      label: '🌐 Página de Agendamentos',
      description: 'Veja sua página de agendamentos onde seus clientes agendam com você.',
      icon: Link,
      featured: true,
      featuredTone: 'sky',
      isActive: activeTab === 'client-page',
      onClick: () => {
        if (isItemLocked('client-page')) {
          onBlockedItemClick?.();
          return;
        }
        handleItemClick(() => onTabChange('client-page'));
        setShowAdminMenu(false);
      },
    },
    {
      id: 'fila-espera',
      label: 'Fila de Espera',
      description: 'Controle a fila de atendimento do estabelecimento.',
      icon: ListOrdered,
      isActive: activeTab === 'fila-espera',
      lockedByPlan: isPlanLockedItem('fila-espera'),
      onClick: () => {
        if (isItemLocked('fila-espera')) {
          onBlockedItemClick?.();
          return;
        }
        if (isPlanLockedItem('fila-espera')) {
          openUpgradeModal();
          return;
        }
        handleItemClick(() => onTabChange('fila-espera'));
        setShowAdminMenu(false);
      },
    },
    {
      id: 'placa-barbearia',
      label: 'Placa Barbearia',
      description: 'Peça a placa com QR Code para divulgar a barbearia.',
      icon: CreditCard,
      isActive: activeTab === 'placa-barbearia',
      onClick: () => {
        if (isItemLocked('placa-barbearia')) {
          onBlockedItemClick?.();
          return;
        }
        handleItemClick(() => onTabChange('placa-barbearia'));
        setShowAdminMenu(false);
      },
    },
    {
      id: 'reviews',
      label: 'Avaliações',
      description: 'Modere avaliações dos clientes antes de publicar.',
      icon: Bell,
      isActive: activeTab === 'reviews',
      showBadge: pendingReviewsCount > 0,
      badgeCount: pendingReviewsCount > 99 ? '99+' : pendingReviewsCount,
      onClick: () => {
        if (isItemLocked('reviews')) {
          onBlockedItemClick?.();
          return;
        }
        handleItemClick(() => onTabChange('reviews'));
        setShowAdminMenu(false);
      },
    },
    {
      id: 'config-horario',
      label: '🕐 Horário de funcionamento',
      description: 'Os dias e as horas em que a barbearia abre e fecha, e o intervalo de almoço.',
      icon: Clock,
      isActive: false,
      onClick: () => openSettingsSection('quiz-section-funcionamento'),
    },
    {
      id: 'config-fotos',
      label: '🖼️ Logo e fotos',
      description: 'Troque a logo e as fotos de capa que o cliente vê na sua página.',
      icon: ImageIcon,
      isActive: false,
      onClick: () => openSettingsSection('quiz-step-foto'),
    },
  ];

  // Ajustes da barbearia (antigo "Menu Admin"): os MESMOS itens de sempre, agora separados
  // por assunto, na ordem em que um dono novo precisa. Nenhuma função foi tirada.
  const ADMIN_MENU_GROUPS: Array<{ id: string; title: string; hint: string; itemIds: string[] }> = [
    { id: 'barbearia', title: '💈 Minha barbearia', hint: 'O básico para receber agendamentos', itemIds: ['config-horario', 'service-categories', 'professionals', 'config-fotos', 'config', 'client-page'] },
    { id: 'clientes', title: '👥 Clientes', hint: 'Quem agenda com você', itemIds: ['clients', 'subscribers', 'reviews', 'fila-espera'] },
    { id: 'dinheiro', title: '💰 Dinheiro', hint: 'O que entra e o que sai', itemIds: ['dashboard', 'expenses', 'taxes', 'receber-adiantado', 'products'] },
    { id: 'divulgar', title: '📣 Divulgar e automatizar', hint: 'WhatsApp, placa e indicações', itemIds: ['whatsapp-reminders', 'placa-barbearia', 'indication'] },
  ];
  const ADMIN_MENU_PANEL_ORDER: string[] = ADMIN_MENU_GROUPS.flatMap((group) => group.itemIds);
  const adminMenuPanelItems: Array<
    | { kind: 'menu'; item: (typeof menuItems)[number] }
    | { kind: 'shortcut'; item: (typeof adminShortcutItems)[number] }
  > = !canAccessAdminMenu
    ? []
    : ADMIN_MENU_PANEL_ORDER.flatMap((id) => {
        const shortcut = adminShortcutItems.find((item) => item.id === id);
        if (shortcut) return [{ kind: 'shortcut' as const, item: shortcut }];
        const menuItem = menuItems.find(
          (item) => item.id === id && (adminMenuItemIds.has(item.id) || id === 'client-page')
        );
        if (menuItem) return [{ kind: 'menu' as const, item: menuItem }];
        return [];
      });

  // Classes de destaque por tom (verde/azul/roxo) — usadas no painel do Menu Admin.
  // Mesmas classes já existentes; só extraídas para reaproveitar entre item "shortcut" e "menu".
  const computeFeaturedToneClasses = (tone: 'cyan' | 'emerald' | 'sky' | 'violet') => ({
    active:
      tone === 'emerald'
        ? 'bg-emerald-600 text-white border-emerald-300'
        : tone === 'sky'
          ? 'bg-sky-600 text-white border-sky-300'
          : tone === 'violet'
            ? 'bg-violet-600 text-white border-violet-300'
            : 'bg-[#0087c9] text-white border-cyan-300',
    idleLight:
      tone === 'emerald'
        ? 'bg-emerald-50 text-emerald-950 border-emerald-400 hover:bg-emerald-100'
        : tone === 'sky'
          ? 'bg-sky-50 text-sky-950 border-sky-400 hover:bg-sky-100'
          : tone === 'violet'
            ? 'bg-violet-50 text-violet-950 border-violet-400 hover:bg-violet-100'
            : 'bg-cyan-50 text-cyan-950 border-cyan-400 hover:bg-cyan-100',
    idleDark:
      tone === 'emerald'
        ? 'bg-emerald-500/25 text-white border-emerald-400/70 hover:bg-emerald-500/35'
        : tone === 'sky'
          ? 'bg-sky-500/25 text-white border-sky-400/70 hover:bg-sky-500/35'
          : tone === 'violet'
            ? 'bg-violet-500/25 text-white border-violet-400/70 hover:bg-violet-500/35'
            : 'bg-[#009EE3]/25 text-white border-cyan-400/70 hover:bg-[#009EE3]/35',
  });

  const resolveAdminCardClassName = (opts: {
    isFeatured: boolean;
    featuredTone: 'cyan' | 'emerald' | 'sky' | 'violet';
    isActive: boolean;
    isPlanLocked: boolean;
    isOnboardingLocked: boolean;
  }) => {
    const base = 'relative w-full flex items-center gap-3 rounded-xl border px-3 py-3 text-left transition-colors';
    const tone = computeFeaturedToneClasses(opts.featuredTone);
    const state = opts.isActive
      ? opts.isFeatured
        ? tone.active
        : isLight
          ? 'bg-gray-900 text-white border-gray-900'
          : 'bg-white text-black border-white'
      : opts.isPlanLocked || opts.isOnboardingLocked
        ? isLight
          ? 'bg-gray-100 text-gray-500 border-gray-200'
          : 'bg-white/5 text-white/45 border-white/10'
        : opts.isFeatured
          ? isLight
            ? tone.idleLight
            : tone.idleDark
          : isLight
            ? 'bg-white text-gray-900 hover:bg-gray-50 border-gray-200'
            : 'bg-white/5 text-white hover:bg-white/10 border-white/10';
    return `${base} ${state}`;
  };

  // Textos auxiliares (mobile fullscreen) — estilo CNH Digital
  const mobileDescriptions: Record<string, string> = {
    notifications: 'Veja avisos de agendamentos, cancelamentos e compras de assinaturas.',
    appointments: 'Veja seus agendamentos, crie reservas e acompanhe o dia.',
    'whatsapp-reminders': 'Conecte o WhatsApp por QR ou código e ative lembretes automáticos para seus clientes.',
    indication: '3 indicados = sistema grátis. 500 indicados = quase R$4 mil/mês.',
    clients: 'Cadastre clientes, veja histórico e anotações importantes.',
    subscribers: 'Gerencie assinantes e planos mensais do seu estabelecimento.',
    'service-categories': 'Crie e organize seus serviços e preços (cupons de descontos e etc).',
    products: 'Cadastre produtos e controle vendas/estoque/comissões.',
    professionals: 'Gerencie profissionais: horários, ausências e bloqueios.',
    dashboard: 'Acompanhe faturamento, pagamentos e repasses.',
    expenses: 'Registre despesas para saber seu lucro real.',
    taxes: 'Configure taxas e veja relatórios por bandeira.',
    'client-page': 'Veja sua página de agendamentos onde seus clientes agendam com você.',
    'placa-barbearia': 'Divulgue seus links em um QR Code bonito para expor no balcão.',
    reviews: 'Modere avaliações dos clientes e publique somente as aprovadas no booking.',
    support: 'Fale com o representante pelo WhatsApp.',
    config: 'Configurações do sistema e do seu estabelecimento.',
    logout: 'Sair da sua conta neste dispositivo.',
    hours: 'Em breve.',
  };

  // Nome e explicação em linguagem simples + palavras que a busca entende.
  // Só muda o TEXTO do cartão dentro de "Ajustes da barbearia"; o clique é o de sempre.
  const ADMIN_MENU_FRIENDLY: Record<string, { label?: string; description?: string; keywords: string }> = {
    'config-horario': { keywords: 'horario horarios funcionamento abre fecha abrir fechar dia dias semana almoco intervalo domingo sabado' },
    'service-categories': { label: 'Serviços e preços', description: 'Mude o nome, o preço e o tempo de cada serviço. Crie categorias e cupons.', keywords: 'servico servicos preco precos valor valores corte barba cupom desconto categoria tempo duracao' },
    professionals: { label: 'Profissionais', description: 'Nome, foto, comissão e horário de trabalho de cada um. Folgas e bloqueios.', keywords: 'profissional profissionais barbeiro barbeiros equipe funcionario comissao porcentagem horario folga ausencia bloqueio almoco intervalo foto nome' },
    'config-fotos': { keywords: 'logo logotipo foto fotos capa imagem imagens carrossel galeria perfil' },
    config: { label: 'Dados e configurações gerais', description: 'Nome da barbearia, comodidades, regras de agendamento e senha de 4 dígitos.', keywords: 'configuracao configuracoes pagina dados nome endereco wifi comodidades senha pin regras cancelamento antecedencia intervalo' },
    'client-page': { label: '🌐 Meu link de agendamento', description: 'O link que você manda para o cliente agendar sozinho.', keywords: 'link pagina agendamento agendar cliente site divulgar instagram compartilhar' },
    clients: { keywords: 'cliente clientes cadastro historico anotacao aniversario telefone' },
    subscribers: { keywords: 'assinante assinantes assinatura plano mensal clube pacote' },
    reviews: { keywords: 'avaliacao avaliacoes estrela nota comentario depoimento' },
    'fila-espera': { keywords: 'fila espera encaixe ordem chegada' },
    dashboard: { description: 'Quanto entrou, quanto cada profissional fez e os repasses.', keywords: 'financeiro dinheiro faturamento ganho ganhei lucro caixa relatorio comissao repasse pagamento' },
    expenses: { keywords: 'despesa despesas gasto gastos conta contas custo aluguel' },
    taxes: { keywords: 'taxa taxas maquininha cartao bandeira credito debito' },
    'receber-adiantado': { keywords: 'saque saques pix pagamento online adiantado mercado pago receber sinal' },
    products: { keywords: 'produto produtos estoque venda pomada bebida' },
    'whatsapp-reminders': { label: 'WhatsApp: lembretes e mensagens', description: 'Conecte o WhatsApp e ligue os avisos automáticos para o cliente.', keywords: 'whatsapp zap lembrete lembretes mensagem mensagens automatica confirmacao aviso aniversario retorno qr' },
    'placa-barbearia': { keywords: 'placa qr code balcao divulgar divulgacao' },
    indication: { keywords: 'indique indicar indicacao ganhe ganhar dinheiro parceiro comissao' },
  };
  // Busca sem acento e sem diferença de maiúscula: "horário" acha "horario".
  const normalizeAdminSearch = (value: string) => {
    let out = '';
    for (const ch of String(value || '').toLowerCase().normalize('NFD')) {
      const code = ch.charCodeAt(0);
      if (code < 0x0300 || code > 0x036f) out += ch;
    }
    return out.trim();
  };
  const adminSearchTokens = normalizeAdminSearch(adminMenuSearch).split(' ').filter(Boolean);
  const adminEntryMatchesSearch = (entry: (typeof adminMenuPanelItems)[number]) => {
    if (adminSearchTokens.length === 0) return true;
    const id = entry.item.id;
    const friendly = ADMIN_MENU_FRIENDLY[id];
    const description = entry.kind === 'shortcut' ? entry.item.description : mobileDescriptions[id] || '';
    const haystack = normalizeAdminSearch(
      [friendly?.label, entry.item.label, friendly?.description, description, friendly?.keywords].filter(Boolean).join(' ')
    );
    return adminSearchTokens.every((token) => haystack.includes(token));
  };
  type AdminMenuPanelRow =
    | (typeof adminMenuPanelItems)[number]
    | { kind: 'heading'; id: string; title: string; hint: string };
  const adminMenuPanelRows: AdminMenuPanelRow[] = ADMIN_MENU_GROUPS.flatMap((group): AdminMenuPanelRow[] => {
    const entries = group.itemIds
      .map((id) => adminMenuPanelItems.find((entry) => entry.item.id === id))
      .filter((entry): entry is (typeof adminMenuPanelItems)[number] => Boolean(entry))
      .filter(adminEntryMatchesSearch);
    if (entries.length === 0) return [];
    return [{ kind: 'heading', id: group.id, title: group.title, hint: group.hint }, ...entries];
  });

  // Nome curto embaixo de cada ícone quando o menu está recolhido (antes era só o desenho).
  const collapsedShortLabels: Record<string, string> = {
    notifications: 'Avisos',
    'top10-clientes': 'Top 5',
    'monthly-goal': 'Meta',
    appointments: 'Agenda',
    'client-page': 'Meu link',
    'admin-menu': 'Ajustes',
    support: 'Contato',
    'feature-requests': 'Suporte',
    'passo-a-passo': 'Ajuda',
    logout: 'Sair',
  };

  if (isMobile && useLegacyMobileMenu) {
    const establishmentName = String(establishment?.name || 'Barbearia').trim() || 'Barbearia';
    const establishmentCode = String(establishment?.code || '').trim();
    const establishmentImage = String(establishment?.logo_url || establishment?.profile_image_url || '').trim();
    const todayLabel = new Date().toLocaleDateString('pt-BR');

    const executeMobileAction = (
      itemId: string,
      action: () => void,
      options?: { respectPlanLock?: boolean }
    ) => {
      if (isItemLocked(itemId)) {
        onBlockedItemClick?.();
        return;
      }
      if (options?.respectPlanLock && isPlanLockedItem(itemId)) {
        abrirBloqueio(itemId);
        return;
      }
      action();
      setIsExpanded(false);
    };

    const openFinancialDashboard = () => {
      executeMobileAction('dashboard', () => {
        if (establishment?.pin_password && establishment.pin_password.length > 0 && !isDashboardUnlocked) {
          onDashboardPinModal?.();
          return;
        }
        onTabChange('financial-dashboard');
      });
    };

    const openSettings = () => {
      executeMobileAction('config', () => {
        if (establishment?.pin_password && establishment.pin_password.length > 0 && !isSettingsUnlocked) {
          onSettingsPinModal?.();
          return;
        }
        onTabChange('settings');
      });
    };

    const mobileActionCardClass = 'bg-[#1f2937]';

    const primaryActions: Array<{
      id: string;
      label: string;
      labelLines?: string[];
      icon: LucideIcon;
      onClick: () => void;
      className: string;
      badge?: number;
    }> = [
      {
        id: 'notifications',
        label: 'Notificações',
        icon: Bell,
        onClick: () => executeMobileAction('notifications', onNotificationsClick || (() => { })),
        className: mobileActionCardClass,
        badge: unreadNotifications > 0 ? unreadNotifications : undefined,
      },
      {
        id: 'top10-clientes',
        label: 'Top 5',
        icon: Crown,
        onClick: () => executeMobileAction('top10-clientes', () => onTabChange('top10-clientes')),
        className: mobileActionCardClass,
      },
      // 🏆 Meta Mensal — dourado para chamar atenção; mostra o % no próprio card.
      // Oculto para colaborador (é benefício financeiro do dono), igual ao desktop.
      ...(isCollaboratorView
        ? []
        : [{
          id: 'monthly-goal',
          label: monthlyGoalPercent === null ? 'Meta Mensal' : `Meta ${monthlyGoalPercent}%`,
          labelLines: monthlyGoalPercent === null
            ? ['Meta', 'Mensal']
            : ['Meta Mensal', `${monthlyGoalPercent}% conquistado`],
          icon: Trophy,
          onClick: () => executeMobileAction('monthly-goal', onMonthlyGoalClick || (() => { })),
          className: 'bg-amber-400 text-black',
        }]),
      {
        id: 'appointments',
        label: 'Meus Agendamentos',
        labelLines: ['Meus', 'Agendamentos'],
        icon: Calendar,
        onClick: () => executeMobileAction('appointments', () => onTabChange('appointments')),
        className: mobileActionCardClass,
      },
      {
        id: 'client-page',
        label: 'Pagina de Agendamentos',
        icon: Link,
        onClick: () => executeMobileAction('client-page', () => onTabChange('client-page')),
        className: mobileActionCardClass,
      },
    ];

    const businessActions: Array<{ id: string; label: string; icon: LucideIcon; onClick: () => void; className: string; badge?: number }> = [
      {
        id: 'subscribers',
        label: 'Meus Assinantes',
        icon: Crown,
        onClick: () => executeMobileAction('subscribers', () => onTabChange('subscribers'), { respectPlanLock: true }),
        className: mobileActionCardClass,
        badge: pendingSubscribersCount > 0 ? pendingSubscribersCount : undefined,
      },
      {
        id: 'whatsapp-reminders',
        label: 'Lembretes para Clientes',
        icon: MessageCircle,
        onClick: () => executeMobileAction('whatsapp-reminders', () => onTabChange('whatsapp-reminders')),
        className: mobileActionCardClass,
      },
      {
        id: 'receber-adiantado',
        label: '💰 Saques / Pagamentos online',
        icon: CreditCard,
        onClick: () => executeMobileAction('receber-adiantado', openReceberAdiantadoSection),
        className: 'bg-sky-600 border border-sky-400/40',
      },
      {
        id: 'indication',
        label: '💰 Ganhe Dinheiro',
        icon: Gift,
        onClick: () => executeMobileAction('indication', () => onTabChange('indication')),
        className: 'bg-emerald-600 border border-emerald-400/40',
      },
      {
        id: 'fila-espera',
        label: 'Fila de Espera',
        icon: ListOrdered,
        onClick: () => executeMobileAction('fila-espera', () => onTabChange('fila-espera'), { respectPlanLock: true }),
        className: mobileActionCardClass,
      },
      {
        id: 'placa-barbearia',
        label: 'Placa Barbearia',
        icon: CreditCard,
        onClick: () => executeMobileAction('placa-barbearia', () => onTabChange('placa-barbearia')),
        className: mobileActionCardClass,
      },
      {
        id: 'reviews',
        label: 'Avaliações',
        icon: Bell,
        onClick: () => executeMobileAction('reviews', () => onTabChange('reviews')),
        className: mobileActionCardClass,
        badge: pendingReviewsCount > 0 ? pendingReviewsCount : undefined,
      },
      {
        id: 'clients',
        label: 'Meus Clientes',
        icon: Users,
        onClick: () => executeMobileAction('clients', () => onTabChange('clients')),
        className: mobileActionCardClass,
      },
      {
        id: 'service-categories',
        label: 'Meus Serviços',
        icon: Layers,
        onClick: () => executeMobileAction('service-categories', () => onTabChange('service-categories')),
        className: mobileActionCardClass,
      },
      {
        id: 'products',
        label: 'Meus Produtos',
        icon: Package,
        onClick: () => executeMobileAction('products', () => onTabChange('products'), { respectPlanLock: true }),
        className: mobileActionCardClass,
      },
      {
        id: 'professionals',
        label: 'Profissionais',
        icon: UserCheck,
        onClick: () => executeMobileAction('professionals', () => onTabChange('professionals')),
        className: mobileActionCardClass,
      },
      {
        id: 'dashboard',
        label: 'Financeiro',
        icon: BarChart3,
        onClick: openFinancialDashboard,
        className: mobileActionCardClass,
      },
      {
        id: 'expenses',
        label: 'Despesas',
        icon: DollarSign,
        onClick: () => executeMobileAction('expenses', () => onTabChange('expenses')),
        className: mobileActionCardClass,
      },
      {
        id: 'taxes',
        label: 'Minhas Taxas',
        icon: Receipt,
        onClick: () => executeMobileAction('taxes', () => onTabChange('taxes')),
        className: mobileActionCardClass,
      },
      {
        id: 'config',
        label: 'Config',
        icon: Settings,
        onClick: openSettings,
        className: mobileActionCardClass,
      },
    ];

    const mainMobileMenuActions: Array<{ id: string; label: string; icon: LucideIcon; onClick: () => void; tone?: 'danger'; isActive?: boolean; badge?: number }> = [
      { id: 'admin-menu', label: 'Ajustes da barbearia', icon: Settings, onClick: openAdminMenu, isActive: showAdminMenu || isAdminTabActive },
      { id: 'support', label: 'Falar com representante', icon: MessageSquare, onClick: () => executeMobileAction('support', () => onTabChange('support')) },
      { id: 'feature-requests', label: 'Falar com suporte', icon: Lightbulb, onClick: () => executeMobileAction('feature-requests', () => onTabChange('feature-requests')), isActive: activeTab === 'feature-requests', badge: unreadFeatureRequestAnswers },
      { id: 'passo-a-passo', label: 'Como funciona', icon: Rocket, onClick: () => executeMobileAction('passo-a-passo', () => onTabChange('passo-a-passo')) },
      { id: 'logout', label: 'Sair', icon: LogOut, onClick: onSignOut, tone: 'danger' },
    ];

    const isMobileActionVisuallyLocked = (itemId: string) =>
      isItemLockedByOnboarding(itemId) || isPlanLockedItem(itemId);

    const getMobileLockedLabel = (itemId: string) =>
      isPlanLockedItem(itemId) ? 'Plano' : isItemLockedByOnboarding(itemId) ? 'Bloqueado' : '';

    if (!isExpanded) {
      return (
        <div className="fixed inset-x-0 top-0 z-40 pointer-events-none">
          <div className="p-3 flex items-center justify-between">
            <div className={`pointer-events-auto flex items-center gap-2 transition-opacity duration-200 ${hideToggleButton ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
              <button
                type="button"
                onClick={() => setIsExpanded(true)}
                className="h-11 w-11 rounded-xl border border-white/20 bg-[#111827] text-white flex items-center justify-center"
                title="Abrir menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded(true)}
                className="h-11 px-3 rounded-xl border border-white/20 bg-[#111827] text-white text-xs font-semibold tracking-wide flex items-center gap-2"
                title="Abrir menu"
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Abrir menu
              </button>
            </div>
            <button
              type="button"
              onClick={onNotificationsClick}
              className="pointer-events-auto h-11 w-11 rounded-xl border border-white/20 bg-[#111827] text-white flex items-center justify-center relative"
              title="Notificacoes"
            >
              <Bell className="h-5 w-5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </div>
      );
    }

    return (
      <>
        {avisoModuloModal}
        {showPlanUpgradeModal && (
          <div
            className="fixed inset-0 z-[130] flex items-start sm:items-center justify-center bg-black/70 p-3 sm:p-4 pt-6 sm:pt-4"
            onClick={closeUpgradeModal}
          >
            <div
              className={`w-full max-w-md rounded-2xl shadow-2xl border ${isLight ? 'bg-white border-gray-200' : 'bg-[#0B0B0B] border-gray-800'} max-h-[85vh] overflow-y-auto overscroll-contain`}
              style={{ WebkitOverflowScrolling: 'touch' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className={`flex items-center justify-between px-4 py-3 border-b ${isLight ? 'border-gray-200' : 'border-gray-800'}`}>
                <div className="flex items-center gap-2">
                  <span className="text-lg">✨</span>
                  <div className={`text-sm font-extrabold ${isLight ? 'text-gray-900' : 'text-white'}`}>
                    Recurso exclusivo
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeUpgradeModal}
                  className={`p-2 rounded-lg ${isLight ? 'hover:bg-gray-100' : 'hover:bg-white/5'}`}
                  aria-label="Fechar"
                  title="Fechar"
                >
                  <span className={isLight ? 'text-gray-700' : 'text-gray-200'}>✕</span>
                </button>
              </div>
              <div className="px-4 py-4 space-y-3">
                <div className={`${isLight ? 'text-gray-900' : 'text-white'} font-semibold`}>
                  ✨ Recurso exclusivo do Plano Diamante
                </div>
                <div className={`${isLight ? 'text-gray-700' : 'text-gray-300'} text-sm leading-relaxed`}>
                  Seu plano Prata não inclui esse recurso. Para liberar, suba para o Diamante.
                </div>
                <button
                  type="button"
                  onClick={redirectUpgradeToDiamanteWhatsapp}
                  className="w-full mt-2 px-4 py-3 rounded-xl font-extrabold text-white bg-gradient-to-r from-fuchsia-600 to-purple-700"
                >
                  💎 Ser Diamante
                </button>
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          aria-label="Fechar menu lateral"
          onClick={() => setIsExpanded(false)}
          className="fixed inset-0 z-30 bg-black/45"
        />
        <div className="fixed left-0 top-0 bottom-0 z-40 w-[min(88vw,22rem)] border-r border-white/10 bg-[#05070d] text-white overflow-hidden">
          <div className="h-full overflow-y-auto overscroll-contain" style={{ WebkitOverflowScrolling: 'touch' }}>
          <div className="px-3 pb-6">
            <div className="pt-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setIsExpanded(false)}
                className="h-10 w-10 rounded-xl border border-white/15 bg-[#111827] flex items-center justify-center"
                title="Fechar menu"
              >
                <Menu className="h-4.5 w-4.5" />
              </button>
              <div className="text-center leading-tight">
                <div className="text-xl">👑</div>
                <div
                  className="text-[28px] text-white leading-none"
                  style={{
                    fontFamily: '"Segoe Script", "Lucida Handwriting", "Brush Script MT", cursive',
                    fontWeight: 700,
                    letterSpacing: '0.5px',
                  }}
                >
                  Agendei Fácil
                </div>
              </div>
              <button
                type="button"
                onClick={onNotificationsClick}
                className="h-10 w-10 rounded-xl border border-white/15 bg-[#111827] flex items-center justify-center relative"
                title="Notificacoes"
              >
                <Bell className="h-4.5 w-4.5" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadNotifications > 99 ? '99+' : unreadNotifications}
                  </span>
                )}
              </button>
            </div>

            <div className="mt-3 rounded-2xl border border-white/10 bg-[#111827] p-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-12 w-12 rounded-full border border-amber-400/60 overflow-hidden bg-black flex items-center justify-center">
                  {establishmentImage ? (
                    <img src={establishmentImage} alt={establishmentName} className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-xl">🏪</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-extrabold leading-[1.15] break-words">
                    Olá, {establishmentName}!
                  </p>
                  <p className="text-white/80 text-sm font-semibold break-words">
                    {establishmentCode ? `Código: ${establishmentCode}` : 'Bem-vindo ao sistema'}
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0f172a] px-2.5 py-2 text-right shrink-0">
                <p className="text-xs text-white/70">Hoje é</p>
                <p className="text-[14px] font-extrabold">{todayLabel}</p>
              </div>
            </div>

            <div className="mt-4">
              <p className="text-lg font-extrabold tracking-wide text-white/90">AÇÕES PRINCIPAIS</p>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {primaryActions.map((action) => {
                  const isLocked = isMobileActionVisuallyLocked(action.id);
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={action.onClick}
                      aria-disabled={isLocked}
                      className={`relative rounded-2xl border px-2 py-2 text-center min-h-[76px] ${
                        isLocked
                          ? 'bg-[#111827] border-white/10 text-white/45'
                          : `border-white/10 ${action.className} text-white`
                      }`}
                    >
                      {isLocked && (
                        <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-[#0f172a] px-1.5 py-0.5 text-[8px] font-black text-white/80">
                          <Lock className="h-2.5 w-2.5" />
                          {getMobileLockedLabel(action.id)}
                        </span>
                      )}
                      {action.badge != null && action.badge > 0 && !isLocked && (
                        <span className="absolute right-2 top-2 min-w-[22px] h-[22px] px-1 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center">
                          {action.badge > 99 ? '99+' : action.badge}
                        </span>
                      )}
                      <action.icon className={`h-4 w-4 mb-2 mx-auto ${isLocked ? 'text-white/35' : 'text-white/95'}`} />
                      <p className={`text-[10px] font-extrabold leading-[1.05] whitespace-normal break-normal ${isLocked ? 'text-white/50' : ''}`}>
                        {Array.isArray(action.labelLines) && action.labelLines.length > 0
                          ? action.labelLines.map((line, lineIdx) => (
                              <span key={`${action.id}-line-${lineIdx}`} className="block">
                                {line}
                              </span>
                            ))
                          : action.label}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 space-y-2">
                {canAccessAdminMenu && mainMobileMenuActions.filter((action) => action.id === 'admin-menu').map((action) => {
                  const Icon = action.icon;
                  const isDanger = action.tone === 'danger';
                  const isAdminMenuAction = action.id === 'admin-menu';
                  const isLocked = isAdminMenuAction && hasAdminPin && !isSettingsUnlocked;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={action.onClick}
                      className={`w-full flex items-center gap-3 rounded-xl border px-3 py-3 text-left ${
                        isDanger
                          ? 'border-red-500/30 bg-red-600/10 text-red-200'
                          : action.isActive
                            ? 'border-white bg-white text-black'
                            : 'border-white/10 bg-[#0f172a] text-white'
                      }`}
                    >
                      <div className="relative">
                        <Icon className="h-5 w-5" />
                        {isLocked && <Lock className="absolute -bottom-1 -right-1 h-3 w-3 text-amber-400" />}
                      </div>
                      <span className="flex-1 text-sm font-extrabold">{action.label}</span>
                      {isAdminMenuAction ? (
                        <ChevronRight className={`h-4 w-4 opacity-70 ${showAdminMenu ? 'rotate-90' : ''}`} />
                      ) : (
                        <ChevronRight className="h-4 w-4 opacity-70" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {canAccessAdminMenu && showAdminMenu && (
            <div className="mt-3 rounded-2xl border border-white/10 bg-[#0b1220] p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-extrabold tracking-wide text-white/90">MENU ADMIN</p>
                  <p className="text-xs text-white/55 font-semibold">Assinantes, pagamentos, equipe e configurações.</p>
                </div>
                <div className="rounded-full border border-white/10 bg-[#0f172a] px-2.5 py-1 text-[10px] font-extrabold text-white/70">
                  Admin
                </div>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {businessActions.map((action) => {
                  const isLocked = isMobileActionVisuallyLocked(action.id);
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={action.onClick}
                      aria-disabled={isLocked}
                      className={`relative rounded-xl border px-1.5 py-2.5 text-center min-h-[72px] ${
                        isLocked
                          ? 'border-white/5 bg-black/25 text-white/35'
                          : `border-white/10 ${action.className} text-white`
                      }`}
                    >
                      {isLocked && (
                        <Lock className="absolute right-1 top-1 h-2.5 w-2.5 text-white/40" />
                      )}
                      {action.badge != null && action.badge > 0 && !isLocked && (
                        <span className="absolute -right-1 -top-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                          {action.badge > 99 ? '99+' : action.badge}
                        </span>
                      )}
                      <action.icon className={`h-4 w-4 mx-auto mb-1.5 ${isLocked ? 'text-white/30' : 'text-white/90'}`} />
                      <p className={`text-[9px] font-extrabold leading-[1.05] whitespace-normal break-normal ${isLocked ? 'text-white/40' : ''}`}>{action.label}</p>
                    </button>
                  );
                })}
              </div>
            </div>
            )}

            <div className="mt-3 space-y-2">
              {mainMobileMenuActions.filter((action) => action.id !== 'admin-menu' && (action.id !== 'feature-requests' || !isCollaboratorView)).map((action) => {
                const Icon = action.icon;
                const isDanger = action.tone === 'danger';
                return (
                  <button
                    key={action.id}
                    type="button"
                    onClick={action.onClick}
                    className={`w-full flex items-center gap-3 rounded-xl border px-3 py-3 text-left ${
                      isDanger
                        ? 'border-red-500/30 bg-red-600/10 text-red-200'
                        : action.isActive
                          ? 'border-white bg-white text-black'
                          : 'border-white/10 bg-[#0f172a] text-white'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="flex-1 text-sm font-extrabold">{action.label}</span>
                    {Number(action.badge || 0) > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center">
                        {Number(action.badge) > 99 ? '99+' : action.badge}
                      </span>
                    )}
                    <ChevronRight className="h-4 w-4 opacity-70" />
                  </button>
                );
              })}
            </div>

            {clearDeviceCacheButton}

            {topMonthlyWinner && !dismissTopWinnerCard ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => executeMobileAction('top10-clientes', () => onTabChange('top10-clientes'))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    executeMobileAction('top10-clientes', () => onTabChange('top10-clientes'));
                  }
                }}
                className="mt-4 w-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-2xl"
                aria-label="Abrir ranking Top 1 do mês"
              >
                <TopMonthlyWinnerCard
                  winner={topMonthlyWinner}
                  className="!p-3"
                  onDismiss={() => setDismissTopWinnerCard(true)}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => executeMobileAction('top10-clientes', () => onTabChange('top10-clientes'))}
                className="mt-4 w-full rounded-2xl border border-white/10 bg-[#111827] px-3 py-3 text-left"
              >
                <p className="text-amber-300 text-xs font-bold">🏆 TOP 1 BARBEIRO</p>
                <p className="text-white text-sm font-extrabold mt-1">Ver destaque do mês e ranking</p>
              </button>
            )}

          </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {avisoModuloModal}
      {/* ✅ Modal de upgrade do Plano (Prata → Diamante) */}
      {showPlanUpgradeModal && (
        <div
          className="fixed inset-0 z-[130] flex items-start sm:items-center justify-center bg-black/70 p-3 sm:p-4 pt-6 sm:pt-4"
          onClick={closeUpgradeModal}
        >
          <div
            className={`w-full max-w-md rounded-2xl shadow-2xl border ${isLight ? 'bg-white border-gray-200' : 'bg-[#0B0B0B] border-gray-800'} max-h-[85vh] overflow-y-auto overscroll-contain`}
            style={{ WebkitOverflowScrolling: 'touch' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-center justify-between px-4 py-3 border-b ${isLight ? 'border-gray-200' : 'border-gray-800'}`}>
              <div className="flex items-center gap-2">
                <span className="text-lg">✨</span>
                <div className={`text-sm font-extrabold ${isLight ? 'text-gray-900' : 'text-white'}`}>
                  Recurso exclusivo
                </div>
              </div>
              <button
                type="button"
                onClick={closeUpgradeModal}
                className={`p-2 rounded-lg ${isLight ? 'hover:bg-gray-100' : 'hover:bg-white/5'}`}
                aria-label="Fechar"
                title="Fechar"
              >
                <span className={isLight ? 'text-gray-700' : 'text-gray-200'}>✕</span>
              </button>
            </div>

            <div className="px-4 py-4 space-y-3">
              <div className={`${isLight ? 'text-gray-900' : 'text-white'} font-semibold`}>
                ✨ Recurso exclusivo do Plano Diamante
              </div>
              <div className={`${isLight ? 'text-gray-700' : 'text-gray-300'} text-sm leading-relaxed`}>
                Seu plano Prata não inclui esse recurso.
                <br />
                Para liberar, o próximo nível é o <strong>Plano Diamante</strong>.
              </div>

              <div className={`mt-2 rounded-xl p-3 border ${isLight ? 'bg-gray-50 border-gray-200' : 'bg-white/5 border-gray-800'}`}>
                <div className={`${isLight ? 'text-gray-900' : 'text-gray-100'} text-sm font-extrabold`}>
                  💎 No Plano DIAMANTE você libera:
                </div>
                <div className={`${isLight ? 'text-gray-700' : 'text-gray-300'} text-sm leading-relaxed mt-2`}>
                  <div className="mt-2 space-y-1">
                    <div>✅ Sistema de estoque de produtos</div>
                    <div>✅ Sistema completo de assinantes</div>
                    <div>✅ Profissionais ilimitados</div>
                    <div>✅ Controle de comissões por profissionais</div>
                    <div>✅ Lembretes automáticos no WhatsApp ILIMITADO</div>
                    <div>✅ O sistema avisa seu cliente 1 hora antes do horário agendado</div>
                    <div>✅ Mensagens ilimitadas para:</div>
                    <div className="pl-4">- Clientes que sumiram</div>
                    <div className="pl-4">- Clientes aniversariantes</div>
                  </div>
                  <div className="mt-2">
                    📲 Seu cliente agenda normalmente e o sistema faz tudo sozinho, sem você precisar lembrar ninguém.
                  </div>
                  <div className="mt-2 font-semibold">
                    Fale com o suporte para ativar o Diamante.
                  </div>
                </div>

                <button
                  type="button"
                  onClick={redirectUpgradeToDiamanteWhatsapp}
                  className="w-full mt-3 px-4 py-3 rounded-xl font-extrabold text-white bg-gradient-to-r from-fuchsia-600 to-purple-700 hover:from-fuchsia-700 hover:to-purple-800 transition-all shadow-lg"
                >
                  💎 Ser Diamante
                </button>
              </div>

              <button
                type="button"
                onClick={closeUpgradeModal}
                className={`w-full px-4 py-2 rounded-xl font-semibold border transition-all ${isLight
                  ? 'bg-white border-gray-300 text-gray-800 hover:bg-gray-50'
                  : 'bg-transparent border-gray-700 text-gray-200 hover:bg-white/5'
                  }`}
              >
                Agora não
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile recolhido: menu some da lateral e volta o botão flutuante */}
      {isMobile && !isExpanded && (
        <div className="fixed inset-x-0 top-0 z-40 pointer-events-none md:hidden">
          <div className="p-3 flex items-center justify-between">
            <div className={`pointer-events-auto flex items-center gap-2 transition-opacity duration-200 ${hideToggleButton ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
              <button
                type="button"
                onClick={() => setIsExpanded(true)}
                className="h-11 w-11 rounded-xl border border-white/20 bg-[#111827] text-white flex items-center justify-center"
                title="Abrir menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded(true)}
                className="h-11 px-3 rounded-xl border border-white/20 bg-[#111827] text-white text-xs font-semibold tracking-wide flex items-center gap-2"
                title="Abrir menu"
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Abrir menu
              </button>
            </div>
            <button
              type="button"
              onClick={onNotificationsClick}
              className="pointer-events-auto h-11 w-11 rounded-xl border border-white/20 bg-[#111827] text-white flex items-center justify-center relative"
              title="Notificacoes"
            >
              <Bell className="h-5 w-5" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Overlay do sidebar antigo (somente desktop). Em mobile isso causava camada escura presa. */}
      {!isMobile && isExpanded && (
        <div
          className="fixed inset-0 bg-black/50 z-30 hidden md:block xl:hidden"
          onClick={() => setIsExpanded(false)}
        />
      )}

      {canAccessAdminMenu && showAdminMenu && (
        <div
          className={`fixed top-0 bottom-0 z-50 border-r shadow-2xl ${
            isMobile ? 'w-[min(88vw,22rem)] left-0 md:hidden' : 'w-80'
          } ${
            isLight ? 'bg-white border-gray-200 text-gray-900' : 'bg-[#070a12] border-white/10 text-white'
          }`}
          style={isMobile ? undefined : { left: isExpanded ? '16rem' : '4rem' }}
        >
          <div className={`flex items-center justify-between px-4 py-4 border-b ${isLight ? 'border-gray-200' : 'border-white/10'}`}>
            <div>
              <div className="text-lg font-extrabold">Ajustes da barbearia</div>
              <div className={`text-xs mt-0.5 ${isLight ? 'text-gray-600' : 'text-white/60'}`}>
                Menu Admin · tudo o que dá para mudar, separado por assunto.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAdminMenu(false)}
              className={`h-9 w-9 rounded-lg flex items-center justify-center ${isLight ? 'hover:bg-gray-100' : 'hover:bg-white/10'}`}
              title="Fechar ajustes"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="px-3 pt-3">
            <div className="relative">
              <Search className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${isLight ? 'text-gray-400' : 'text-white/50'}`} />
              <input
                type="search"
                value={adminMenuSearch}
                onChange={(event) => setAdminMenuSearch(event.target.value)}
                placeholder="O que você quer mudar? Ex.: horário, preço"
                aria-label="Buscar nos ajustes da barbearia"
                className={`w-full rounded-xl border py-2.5 pl-9 pr-3 text-sm outline-none ${isLight ? 'border-gray-300 bg-white text-gray-900 placeholder-gray-400' : 'border-white/15 bg-white/5 text-white placeholder-white/40'}`}
              />
            </div>
          </div>

          <div className="p-3 space-y-2 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 148px)' }}>
            {/* Adicionais que a barbearia ainda não tem: ficam à vista toda vez que o dono abre os ajustes.
                Cartão claro, com a cor de cada texto escrita. Some enquanto ele está usando a busca. */}
            {modulosQueFaltam.length > 0 && adminSearchTokens.length === 0 ? (
              <div
                className="rounded-2xl p-3"
                style={{ background: 'linear-gradient(180deg,#FFF4D6 0%,#FFFFFF 70%)', border: '2px dashed #F5A524' }}
              >
                <div className="text-[13px] font-black leading-snug text-gray-900">🔥 Você ainda não tem</div>
                <div className="text-[11px] leading-snug text-gray-600">Toque para ativar na sua barbearia.</div>
                <div className="mt-2.5 space-y-2">
                  {modulosQueFaltam.map((m) => (
                    <button
                      key={`falta-${m.key}`}
                      type="button"
                      onClick={() => setAvisoModulo(m.key)}
                      className="flex w-full items-center gap-2.5 rounded-xl border border-gray-200 bg-white p-2.5 text-left shadow-sm transition hover:border-emerald-500"
                    >
                      <img
                        src={m.imagem}
                        alt=""
                        width={44}
                        height={44}
                        className="h-11 w-11 shrink-0 rounded-xl object-cover"
                        style={{ background: '#0B1711' }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] font-extrabold leading-snug text-gray-900">{m.nome}</span>
                        <span className="mt-0.5 block text-[12px] font-bold leading-snug text-emerald-700">
                          + R$ {precoEmReais(m.precoCents)}/mês
                        </span>
                      </span>
                      <span
                        className="shrink-0 rounded-lg px-3 py-2 text-[12px] font-extrabold text-white"
                        style={{ background: '#0A7C55' }}
                      >
                        Ativar
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {adminMenuPanelRows.map((entry) => {
              if (entry.kind === 'heading') {
                return (
                  <div key={`admin-group-${entry.id}`} className="px-1 pt-3 first:pt-0">
                    <div className={`text-[13px] font-black ${isLight ? 'text-gray-900' : 'text-white'}`}>{entry.title}</div>
                    <div className={`text-[11px] ${isLight ? 'text-gray-500' : 'text-white/50'}`}>{entry.hint}</div>
                  </div>
                );
              }
              if (entry.kind === 'menu') {
                const item = entry.item;
                const Icon = item.icon;
                const isPlanLocked = Boolean((item as any).lockedByPlan);
                const isOnboardingLocked = !isPlanLocked && isItemLockedByOnboarding(item.id);
                const isFeatured = Boolean((item as any).featured);
                const featuredTone = ((item as any).featuredTone || 'cyan') as 'cyan' | 'emerald' | 'sky' | 'violet';
                return (
                  <button
                    key={`admin-${item.id}`}
                    type="button"
                    onClick={() => {
                      item.onClick();
                      if (!isPlanLocked && !isOnboardingLocked) {
                        setShowAdminMenu(false);
                      }
                    }}
                    className={resolveAdminCardClassName({ isFeatured, featuredTone, isActive: Boolean(item.isActive), isPlanLocked, isOnboardingLocked })}
                  >
                    <div className="relative">
                      <Icon className="h-5 w-5" />
                      {(isPlanLocked || isOnboardingLocked) && (
                        <Lock className="absolute -bottom-1 -right-1 h-3 w-3 text-amber-400" />
                      )}
                      {item.showBadge && (
                        <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center font-bold leading-none">
                          {item.badgeCount}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold leading-snug">
                        {ADMIN_MENU_FRIENDLY[item.id]?.label || item.label}
                      </div>
                      <div className={`text-[11px] mt-0.5 ${item.isActive ? 'opacity-70' : isLight ? 'text-gray-500' : 'text-white/50'}`}>
                        {isPlanLocked ? textoDoBloqueio(item.id) : isOnboardingLocked ? 'Bloqueado pelo passo a passo' : ADMIN_MENU_FRIENDLY[item.id]?.description || mobileDescriptions[item.id] || 'Abrir opção administrativa'}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 opacity-50" />
                  </button>
                );
              }

              const item = entry.item;
              const Icon = item.icon;
              const isPlanLocked = Boolean(item.lockedByPlan);
              const isOnboardingLocked = !isPlanLocked && isItemLockedByOnboarding(item.id);
              const isFeatured = Boolean(item.featured);
              const featuredTone = item.featuredTone || 'cyan';
              return (
                <button
                  key={`admin-shortcut-${item.id}`}
                  type="button"
                  onClick={item.onClick}
                  className={resolveAdminCardClassName({ isFeatured, featuredTone, isActive: Boolean(item.isActive), isPlanLocked, isOnboardingLocked })}
                >
                  <div className="relative">
                    <Icon className="h-5 w-5" />
                    {(isPlanLocked || isOnboardingLocked) && (
                      <Lock className="absolute -bottom-1 -right-1 h-3 w-3 text-amber-400" />
                    )}
                    {item.showBadge && (
                      <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center font-bold leading-none">
                        {item.badgeCount}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-extrabold leading-snug">
                      {ADMIN_MENU_FRIENDLY[item.id]?.label || item.label}
                    </div>
                    <div className={`text-[11px] mt-0.5 ${item.isActive ? 'opacity-70' : isLight ? 'text-gray-500' : 'text-white/50'}`}>
                      {isPlanLocked ? textoDoBloqueio(item.id) : isOnboardingLocked ? 'Bloqueado pelo passo a passo' : ADMIN_MENU_FRIENDLY[item.id]?.description || item.description}
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 opacity-50" />
                </button>
              );
            })}
            {adminMenuPanelRows.length === 0 && (
              <div className={`rounded-xl border px-3 py-4 text-center text-sm ${isLight ? 'border-gray-200 text-gray-600' : 'border-white/10 text-white/70'}`}>
                Não achei nada com essa palavra. Tente outra, como &quot;horário&quot; ou &quot;preço&quot;.
              </div>
            )}
          </div>
        </div>
      )}

      <div
        aria-hidden="true"
        // Só em tela grande (xl) o menu aberto empurra a agenda. No tablet ele abre por cima:
        // empurrar faz a agenda inteira ser redesenhada, e era isso que travava tablet e celular fraco.
        className={`hidden md:block flex-shrink-0 ${isExpanded ? 'w-16 xl:w-64' : 'w-16'}`}
      />

      {(!isMobile || isExpanded) && (
      <div
        className={`flex fixed left-0 top-0 bottom-0 border-r z-40 flex-col ${isExpanded ? 'w-64' : 'w-16'
          } ${isLight ? 'bg-white border-gray-200' : 'bg-[#0b0b0d] border-gray-800'
          }`}
        style={{ minHeight: '100vh' }}
      >
        {/* Botão de toggle */}
        <div
          className={`flex justify-between items-center p-2 border-b flex-shrink-0 ${isLight ? 'bg-white border-gray-200' : 'bg-[#0b0b0d] border-gray-800'
            }`}
        >
          {isExpanded && (
            <button
              onClick={() => setIsExpanded(false)}
              className={`text-sm font-medium transition-colors cursor-pointer ${isLight ? 'text-gray-700 hover:text-black' : 'text-white hover:text-gray-300'
                }`}
              title="Recolher menu"
            >
              CLIQUE PARA RECOLHER
            </button>
          )}
          <div className="flex items-center gap-2">
            <button
              data-sidebar-toggle
              onClick={() => setIsExpanded(!isExpanded)}
              className={`p-2.5 rounded-lg hover:bg-gray-800 transition-colors relative border-2 ${!isExpanded
                ? isLight
                  ? 'border-gray-400 bg-white hover:bg-gray-50'
                  : 'border-white bg-gray-900'
                : 'border-transparent hover:bg-transparent'
                }`}
              title={isExpanded ? 'Recolher menu' : 'Clique para abrir o menu'}
            >
              {isExpanded ? (
                <ChevronLeft className={`h-5 w-5 ${isLight ? 'text-gray-800' : 'text-white'}`} />
              ) : (
                <ChevronRight className={`h-5 w-5 ${isLight ? 'text-gray-800' : 'text-white'}`} />
              )}
            </button>
            {!isExpanded && (
              <div
                className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg shadow-lg whitespace-nowrap flex items-center gap-1.5 ${isLight ? 'bg-white text-gray-900 border border-gray-200' : 'bg-black text-white'
                  }`}
              >
                <span>☰</span>
                <span>MENU</span>
              </div>
            )}
          </div>
        </div>

        {/* Lista de itens do menu */}
        <nav
          ref={navRef}
          onScroll={updateMenuScrollHint}
          className={`p-2 space-y-1 overflow-y-auto flex-1 scrollbar-hide ${isLight ? 'bg-white' : 'bg-[#0b0b0d]'
            }`}
          style={{ minHeight: 0 }}
        >
          {/* Controle simples de cor do sistema (acima do Passo a passo) */}
          {onToggleLayoutTheme && (
            <div className="mb-3">
              {isExpanded ? (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs flex items-center justify-between gap-2 ${isLight
                    ? 'bg-gray-100 border-gray-300 text-gray-900'
                    : 'bg-black/80 border-gray-700 text-gray-100'
                    }`}
                >
                  <span className="font-semibold">Cor do Sistema</span>
                  <button
                    type="button"
                    onClick={onToggleLayoutTheme}
                    className="inline-flex items-center justify-center px-3 py-1.5 rounded-md text-[11px] font-semibold transition-colors shadow-sm bg-white text-gray-900 hover:bg-gray-100"
                  >
                    {useLightLayout ? 'Preto' : 'Claro'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onToggleLayoutTheme}
                  className={`w-full flex items-center justify-center px-2 py-2 rounded-lg text-[10px] font-medium transition-colors ${isLight
                    ? 'text-gray-900 hover:bg-gray-100'
                    : 'text-white hover:bg-gray-800'
                    }`}
                  title="Cor do Sistema"
                >
                  Cor
                </button>
              )}
            </div>
          )}

          {sidebarMenuItems.map((item, index) => {
            const Icon = item.icon;
            const isIndicationItem = item.id === 'indication';
            const isMonthlyGoalItem = item.id === 'monthly-goal';
            const isWhatsappPremiumItem = item.id === 'whatsapp-reminders';
            const isSubscribersItem = item.id === 'subscribers';
            const isAppointmentsItem = item.id === 'appointments';
            const isBookingPageItem = item.id === 'client-page';
            const isLastItem = index === sidebarMenuItems.length - 1;
            const isPlanLocked = Boolean((item as any).lockedByPlan);
            const isOnboardingLocked = !isPlanLocked && isItemLockedByOnboarding(item.id);
            const shouldHighlightAppointmentsShortcut =
              isAppointmentsTutorialRunning && item.id === 'appointments' && activeTab !== 'appointments';

            return (
              <React.Fragment key={item.id}>
                <div className="relative">
                  <button
                    onClick={item.onClick}
                    data-tutorial-id={`menu-${item.id}`}
                    // ⚠️ Não desabilitar itens bloqueados pelo onboarding:
                    // queremos permitir o clique para mostrar a mensagem de "siga o passo a passo".
                    // Só desabilitamos itens realmente "Em breve" (sem ação).
                    disabled={item.id === 'hours'}
                    className={`w-full flex items-center rounded-lg transition-colors group ${isExpanded ? 'gap-3 px-3 py-3' : 'flex-col justify-center gap-1 px-0.5 py-2'} ${isMonthlyGoalItem
                      ? 'bg-amber-400 text-black hover:bg-amber-500 border border-amber-200'
                      : isIndicationItem
                      ? item.isActive
                        ? 'bg-white text-black shadow-md'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : isAppointmentsItem
                        ? item.isActive
                          ? 'bg-[#ff5a3c] text-white border border-[#ffb38a]/40'
                          : 'bg-[#ff7a4d] text-white hover:bg-[#ff6a3d] border border-[#ffc299]/30'
                      : isBookingPageItem
                        ? item.isActive
                          ? 'bg-[#2f7fe6] text-white border border-[#90e0ef]/40'
                          : 'bg-[#3b8ef0] text-white hover:bg-[#2f7fe6] border border-[#ade8f4]/30'
                      : isSubscribersItem && !isPlanLocked && !item.disabled
                        ? item.isActive
                          ? 'bg-fuchsia-600 text-white border border-fuchsia-300/40'
                          : 'bg-fuchsia-600 text-white hover:bg-fuchsia-700 border border-fuchsia-300/30'
                      : isWhatsappPremiumItem
                        ? item.disabled
                          ? isLight
                            ? 'bg-gray-100 text-gray-400 cursor-not-allowed opacity-60'
                            : 'bg-transparent text-gray-500 cursor-not-allowed opacity-50'
                          : item.isActive
                            ? 'bg-amber-400 text-black border border-amber-200'
                            : 'bg-amber-300 text-black hover:bg-amber-400 border border-amber-200'
                        : isPlanLocked
                          ? isLight
                            ? 'bg-gray-100 text-gray-500 border border-gray-200 opacity-75 hover:bg-gray-100'
                            : 'bg-transparent text-gray-500 opacity-60 hover:bg-white/5'
                          : item.isActive
                            ? isLight
                              ? 'bg-gray-900 text-white shadow-md'
                              : 'bg-white text-black shadow-md'
                            : item.disabled
                              ? item.id === 'hours'
                                ? isLight
                                  ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                                  : 'bg-transparent text-gray-500 cursor-not-allowed opacity-50'
                                : isLight
                                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed opacity-60'
                                  : 'bg-transparent text-gray-500 cursor-not-allowed opacity-50'
                              : isLight
                                ? 'bg-white text-gray-800 hover:bg-gray-100 border border-gray-200'
                                : 'bg-transparent text-white'
                      } ${shouldHighlightAppointmentsShortcut
                        ? 'ring-2 ring-yellow-300'
                        : ''
                      }`}
                    title={item.tooltip || (isExpanded ? '' : item.label)}
                  >
                    <div className="relative">
                      <Icon
                        className={`h-5 w-5 flex-shrink-0 ${isMonthlyGoalItem
                          ? 'text-black'
                          : isIndicationItem
                          ? item.isActive
                            ? 'text-black'
                            : 'text-white'
                          : isAppointmentsItem || isBookingPageItem
                            ? 'text-white'
                          : isSubscribersItem && !isPlanLocked && !item.disabled
                            ? 'text-white'
                          : isWhatsappPremiumItem
                            ? item.disabled
                              ? 'text-gray-500'
                              : 'text-black'
                            : isPlanLocked
                              ? 'text-gray-500'
                              : item.disabled
                                ? item.id === 'hours'
                                  ? isLight ? 'text-gray-400' : 'text-black'
                                  : 'text-gray-500'
                                : item.isActive
                                  ? isLight
                                    ? 'text-white'
                                    : 'text-black'
                                  : isLight
                                    ? 'text-gray-700'
                                    : 'text-white'
                          }`}
                      />
                      {(isPlanLocked || isOnboardingLocked) && (
                        <span className="absolute -bottom-1 -right-1">
                          <Lock className="h-3 w-3 text-gray-500" />
                        </span>
                      )}
                      {item.showBadge && (
                        <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center">
                          {item.badgeCount}
                        </span>
                      )}
                      {shouldHighlightAppointmentsShortcut && !isExpanded && (
                        <span className="absolute -bottom-2 -right-2 bg-yellow-300 text-black text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                          aqui
                        </span>
                      )}
                    </div>

                    {!isExpanded && collapsedShortLabels[item.id] && (
                      <span className="block w-full truncate text-center text-[9px] font-semibold leading-none">
                        {collapsedShortLabels[item.id]}
                      </span>
                    )}

                    {isExpanded && isMonthlyGoalItem && (
                      <>
                        {/* 🏆 Meta Mensal: mostra o progresso SEM precisar abrir —
                            é o que motiva o barbeiro a vender mais. */}
                        <span className="flex flex-col items-start leading-tight min-w-0">
                          <span className="text-sm font-extrabold text-black whitespace-nowrap">
                            {item.label}
                          </span>
                          <span className="text-[11px] font-bold text-black/70 whitespace-nowrap">
                            {monthlyGoalPercent === null
                              ? 'ganhe desconto na mensalidade'
                              : monthlyGoalPercent >= 100
                                ? '🎉 mensalidade grátis!'
                                : `${monthlyGoalPercent}% conquistado · faltam ${100 - monthlyGoalPercent}%`}
                          </span>
                        </span>
                        {monthlyGoalPercent !== null && (
                          <span className="ml-auto flex-shrink-0 text-sm font-black text-black bg-white/50 rounded-lg px-2 py-1">
                            {monthlyGoalPercent}%
                          </span>
                        )}
                      </>
                    )}

                    {isExpanded && !isMonthlyGoalItem && (
                      <>
                        <span
                          className={`text-sm font-medium whitespace-nowrap ${isIndicationItem
                            ? item.isActive
                              ? 'text-black'
                              : 'text-white'
                            : isAppointmentsItem || isBookingPageItem
                              ? 'text-white font-semibold'
                            : isSubscribersItem && !isPlanLocked && !item.disabled
                              ? 'text-white font-extrabold tracking-wide'
                            : isWhatsappPremiumItem
                              ? item.disabled
                                ? 'text-gray-400'
                                : 'text-black'
                              : isPlanLocked
                                ? isLight ? 'text-gray-600' : 'text-gray-300'
                                : item.disabled && item.id === 'hours'
                                  ? isLight
                                    ? 'text-gray-500'
                                    : 'text-black'
                                  : item.isActive
                                    ? isLight
                                      ? 'text-white'
                                      : 'text-black'
                                    : isLight
                                      ? 'text-gray-800'
                                      : 'text-white'
                            }`}
                        >
                          {isOnboardingLocked ? `🔒 ${item.label}` : item.label}
                        </span>
                        {shouldHighlightAppointmentsShortcut && (
                          <span className="text-[11px] font-bold px-2 py-1 rounded-md bg-yellow-300 text-black ml-2">
                            👉 Clique aqui
                          </span>
                        )}
                        {item.id !== 'config' && (
                          <ChevronRight
                            className={`h-4 w-4 flex-shrink-0 opacity-50 ml-auto ${isIndicationItem
                              ? item.isActive
                                ? 'text-black'
                                : 'text-white'
                              : isAppointmentsItem || isBookingPageItem
                                ? 'text-white'
                              : isSubscribersItem && !isPlanLocked && !item.disabled
                                ? 'text-white'
                              : isWhatsappPremiumItem
                                ? item.disabled
                                  ? 'text-gray-400'
                                  : 'text-black'
                                : item.disabled && item.id === 'hours'
                                  ? isLight
                                    ? 'text-gray-500'
                                    : 'text-black'
                                  : item.isActive
                                    ? isLight
                                      ? 'text-white'
                                      : 'text-black'
                                    : isLight
                                      ? 'text-gray-700'
                                      : 'text-white'
                              }`}
                          />
                        )}
                      </>
                    )}
                  </button>

                  {/* Tooltip para menu recolhido */}
                  {!isExpanded && !item.disabled && (
                    <div className="absolute left-full ml-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50">
                      {item.label}
                      {item.tooltip && (
                        <div className="text-gray-300 text-xs mt-1">
                          {item.tooltip}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Atalho destacado abaixo do Indique e Ganhe */}
                {item.id === 'indication' && (
                  <div className="relative mt-2">
                    <button
                      onClick={() => {
                        if (onboardingStep < 4) {
                          onBlockedItemClick?.();
                          return;
                        }
                        handleItemClick(openReceberAdiantadoSection);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg transition-colors group ${activeTab === 'receber-adiantado' || isReceberAdiantadoOpen
                          ? 'bg-white text-black shadow-md'
                          : 'bg-sky-600 text-white hover:bg-sky-700 border border-sky-400/40'
                        }`}
                      title={isExpanded ? '' : ('Saques / Pagamentos online')}
                      aria-label={'Saques / Pagamentos online'}
                    >
                      <CreditCard
                        className={`h-5 w-5 flex-shrink-0 ${activeTab === 'receber-adiantado' || isReceberAdiantadoOpen ? 'text-black' : 'text-white'
                          }`}
                      />
                      {isExpanded && (
                        <>
                          <span className={`text-sm font-medium whitespace-nowrap ${activeTab === 'receber-adiantado' || isReceberAdiantadoOpen ? 'text-black' : 'text-white'}`}>
                            {'💰 Saques / Pag. online'}
                          </span>
                          <ChevronRight className={`h-4 w-4 flex-shrink-0 opacity-60 ml-auto ${activeTab === 'receber-adiantado' || isReceberAdiantadoOpen ? 'text-black' : 'text-white'}`} />
                        </>
                      )}
                    </button>

                    {/* Tooltip para menu recolhido */}
                    {!isExpanded && (
                      <div className="absolute left-full ml-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50">
                        {'💰 Saques / Pagamentos online'}
                      </div>
                    )}

                    {/* ✅ Botão "FILA DE ESPERA" (aba lateral/painel) abaixo de "Receber adiantado" */}
                    <div className="relative mt-2">
                      {/*
                        Regras de bloqueio:
                        - Plano Prata: bloqueado (upgrade)
                        - Onboarding incompleto: bloqueado (mostrar passo a passo)
                      */}
                      <button
                        onClick={() => {
                          if (isItemLocked('fila-espera')) {
                            onBlockedItemClick?.();
                            return;
                          }
                          if (isPlanLockedItem('fila-espera')) {
                            openUpgradeModal();
                            return;
                          }
                          handleItemClick(() => onTabChange('fila-espera'));
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg transition-colors group ${activeTab === 'fila-espera'
                            ? 'bg-white text-black shadow-md'
                            : isPlanLockedItem('fila-espera') || isItemLocked('fila-espera')
                              ? 'bg-white/5 text-gray-400 opacity-60 cursor-not-allowed'
                              : 'bg-purple-700 text-white hover:bg-purple-800'
                          }`}
                        title={isExpanded ? '' : 'Fila de espera'}
                        aria-label="Fila de espera"
                      >
                        <div className="relative">
                          <ListOrdered
                            className={`h-5 w-5 flex-shrink-0 ${activeTab === 'fila-espera'
                                ? 'text-black'
                                : isPlanLockedItem('fila-espera') || isItemLocked('fila-espera')
                                  ? 'text-gray-500'
                                  : 'text-white'
                              }`}
                          />
                          {(isPlanLockedItem('fila-espera') || isItemLocked('fila-espera')) && (
                            <span className="absolute -bottom-1 -right-1">
                              <Lock className="h-3 w-3 text-gray-500" />
                            </span>
                          )}
                        </div>
                        {isExpanded && (
                          <>
                            <span
                              className={`text-sm font-extrabold whitespace-nowrap ${activeTab === 'fila-espera' ? 'text-black' : isPlanLockedItem('fila-espera') ? 'text-gray-300' : 'text-white'
                                }`}
                            >
                              FILA DE ESPERA
                            </span>
                            <ChevronRight
                              className={`h-4 w-4 flex-shrink-0 opacity-60 ml-auto ${activeTab === 'fila-espera' ? 'text-black' : isPlanLockedItem('fila-espera') ? 'text-gray-400' : 'text-white'
                                }`}
                            />
                          </>
                        )}
                      </button>

                      {!isExpanded && (
                        <div className="absolute left-full ml-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50">
                          Fila de espera
                        </div>
                      )}
                    </div>

                    {/* ✅ Botão "PLACA BARBEARIA" abaixo de "FILA DE ESPERA" */}
                    <div className="relative mt-2">
                      <button
                        onClick={() => {
                          if (isItemLocked('placa-barbearia')) {
                            onBlockedItemClick?.();
                            return;
                          }
                          handleItemClick(() => onTabChange('placa-barbearia'));
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg transition-colors group ${activeTab === 'placa-barbearia'
                          ? 'bg-white text-black shadow-md'
                          : isItemLocked('placa-barbearia')
                            ? 'bg-white/5 text-gray-400 opacity-60 cursor-not-allowed'
                            : 'bg-cyan-700 text-white hover:bg-cyan-800'
                          }`}
                        title={isExpanded ? '' : 'Placa Barbearia'}
                        aria-label="Placa Barbearia"
                      >
                        <CreditCard
                          className={`h-5 w-5 flex-shrink-0 ${activeTab === 'placa-barbearia'
                            ? 'text-black'
                            : isItemLocked('placa-barbearia')
                              ? 'text-gray-500'
                              : 'text-white'
                            }`}
                        />
                        {isExpanded && (
                          <>
                            <span
                              className={`text-sm font-extrabold whitespace-nowrap ${activeTab === 'placa-barbearia' ? 'text-black' : 'text-white'}`}
                            >
                              PLACA BARBEARIA
                            </span>
                            <ChevronRight
                              className={`h-4 w-4 flex-shrink-0 opacity-60 ml-auto ${activeTab === 'placa-barbearia' ? 'text-black' : 'text-white'}`}
                            />
                          </>
                        )}
                      </button>

                      {!isExpanded && (
                        <div className="absolute left-full ml-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50">
                          Placa Barbearia
                        </div>
                      )}
                    </div>

                    {/* ✅ Botão "AVALIAÇÕES" abaixo de "PLACA BARBEARIA" */}
                    <div className="relative mt-2">
                      <button
                        onClick={() => {
                          if (isItemLocked('reviews')) {
                            onBlockedItemClick?.();
                            return;
                          }
                          handleItemClick(() => onTabChange('reviews'));
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg transition-colors group ${
                          activeTab === 'reviews'
                            ? 'bg-white text-black shadow-md'
                            : isItemLocked('reviews')
                              ? 'bg-white/5 text-gray-400 opacity-60 cursor-not-allowed'
                              : 'bg-gray-800 text-white hover:bg-gray-900'
                        }`}
                        title={isExpanded ? '' : 'Avaliações'}
                        aria-label="Avaliações"
                      >
                        <div className="relative">
                          <Bell
                            className={`h-5 w-5 flex-shrink-0 ${
                              activeTab === 'reviews'
                                ? 'text-black'
                                : isItemLocked('reviews')
                                  ? 'text-gray-500'
                                  : 'text-white'
                            }`}
                          />
                          {pendingReviewsCount > 0 && (
                            <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center font-bold leading-none">
                              {pendingReviewsCount > 99 ? '99+' : pendingReviewsCount}
                            </span>
                          )}
                        </div>
                        {isExpanded && (
                          <>
                            <span
                              className={`text-sm font-extrabold whitespace-nowrap ${
                                activeTab === 'reviews' ? 'text-black' : 'text-white'
                              }`}
                            >
                              AVALIAÇÕES
                            </span>
                            <ChevronRight
                              className={`h-4 w-4 flex-shrink-0 opacity-60 ml-auto ${
                                activeTab === 'reviews' ? 'text-black' : 'text-white'
                              }`}
                            />
                          </>
                        )}
                      </button>

                      {!isExpanded && (
                        <div className="absolute left-full ml-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 whitespace-nowrap z-50">
                          Avaliações
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Divisória entre botões */}
                {!isLastItem && (
                  <div className={`h-px w-full ${item.isActive ? 'bg-black opacity-20' : 'bg-white opacity-50'}`}></div>
                )}
              </React.Fragment>
            );
          })}

          {clearDeviceCacheButton}

          {isMobile && isExpanded && showMenuScrollHint && (
            <div className="sticky bottom-0 pt-2 pointer-events-none">
              <div
                className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold text-center ${
                  isLight
                    ? 'bg-white/95 border-gray-300 text-gray-700'
                    : 'bg-black/80 border-gray-700 text-gray-200'
                }`}
              >
                ⬇ Arraste para ver mais opcoes
              </div>
            </div>
          )}
        </nav>

      </div>
      )}
    </>
  );
};

export default Sidebar;
