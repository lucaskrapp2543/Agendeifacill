import { formatBookingWeekdays, getCommonBookingWeekdays, isBookingDayAllowedForServices } from '../utils/serviceBookingDays';
import { mergeFreshCatalog, useRefreshOnReturn } from '../utils/bookingCatalogRefresh';
import { addMonths, endOfMonth, format, isSameMonth, startOfMonth, subMonths } from 'date-fns';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock, Loader2, MapPin, ScissorsLineDashed, Sparkles, User, X } from 'lucide-react';
import { PaymentModal } from '../components/PaymentModal';
import { BookingPaymentChoice, type BookingPayMethod } from '../components/BookingPaymentChoice';
import { buildWhatsappSuccessNote, fetchBookingWhatsappInfo, type BookingWhatsappInfo } from '../lib/bookingWhatsappInfo';
import { SubscriptionPixModal } from '../components/SubscriptionPixModal';
import { TimeSlotSelector } from '../components/TimeSlotSelector';
import { useToast } from '../components/ui/Toaster';
import { storagePublicUrlForBrowser, fallbackToOriginalStorageImage } from '../utils/storagePublicUrl';
import { isClientBookingBlocked, useClientBookingBlocked } from '../lib/clientBookingBlock';
import { AvailableSlotsPanel } from '../components/AvailableSlotsPanel';
import { establishmentHasMercadoPago } from '../utils/establishmentPaymentFlags';
import {
  isClientAfcoinsEnabledForEstablishment,
  registerAfcoinBookingEvent,
  registerAfcoinLocalPayBundle,
} from '../utils/afcoin';
import { AFCOIN_POINTS_LOCAL, AFCOIN_POINTS_ONLINE, isLocalAfcoinPaymentMethod } from '../utils/appointmentPayment';
import { checkMonthlyLimit } from '../utils/monthlyLimitValidation';
import { assinanteSoNaSemanaAtual, checkSubscriberWeekRules, diaEstaNaSemanaAtual } from '../utils/subscriberWeekRules';
import { PENDING_BOOKING_BLOCK_MESSAGE, validatePendingClientBookingLimit } from '../utils/pendingClientBookingValidation';
import { resolveShowcaseDateKey } from '../utils/showcaseEstablishment';
import {
  buildCouponPayloadFields,
  computeCouponDiscount,
  normalizeCouponCode,
  validateDiscountCoupon,
  type AppliedCoupon,
} from '../utils/discountCoupon';
import {
  buildBusinessHoursForDate,
  buildNormalPayload,
  buildPendingPaymentPayload,
  buildSubscriberPayload,
  checkAppointmentConflict,
  ensureGuestSession,
  getMinimumAdvanceMinutes,
  getScheduleIntervalMinutes,
  loadEstablishmentAndServices,
  loadExistingAppointmentsForDate,
  loadSubscriberPlanOptions,
  loadSubscriptionPlanForRenewal,
  resolvePaymentRequirement,
  resolveSubscriberByPhone,
  servicesForProfessional,
  supabase,
  withTimeout,
  type PaymentRequirement,
  type SimpleProfessional,
  type SimpleService,
  type SimpleSubscriberOption,
} from '../utils/bookingSimpleEngine';

/**
 * Página de agendamento simples — /booking/:id/af
 *
 * Versão ultra-simplificada da página /booking/:id (BookingPage.tsx), feita para
 * clientes com pouca familiaridade com tecnologia: uma pergunta por tela, botões
 * grandes, sem chat, sem login. Usa o mesmo banco de dados e cria agendamentos
 * 100% compatíveis com o dashboard do estabelecimento.
 *
 * Esta página é totalmente isolada de BookingPage.tsx — ver src/utils/bookingSimpleEngine.ts
 * para a lógica de agendamento copiada (não compartilhada) de lá.
 */

type WizardStep = 'welcome' | 'slots' | 'name' | 'phone' | 'subscriber_choice' | 'expired_choice' | 'professional' | 'service' | 'datetime' | 'summary' | 'payment_mode' | 'payment' | 'success';

const STEP_ORDER: WizardStep[] = ['welcome', 'name', 'phone', 'professional', 'service', 'datetime', 'summary'];

interface WizardState {
  clientName: string;
  clientWhatsapp: string;
  professional: SimpleProfessional | null;
  services: SimpleService[];
  selectedDate: string; // yyyy-MM-dd
  selectedTime: string;
}

const INITIAL_STATE: WizardState = {
  clientName: '',
  clientWhatsapp: '',
  professional: null,
  services: [],
  selectedDate: '',
  selectedTime: '',
};

const GOLD = '#E6C78B';

const BIG_BUTTON = 'w-full min-h-[58px] rounded-2xl text-lg font-extrabold transition-colors px-6 py-4';
const PRIMARY_BUTTON = `${BIG_BUTTON} bg-[#E6C78B] text-black hover:bg-[#f0d69c] disabled:opacity-30 disabled:cursor-not-allowed`;
const INPUT_CLASS =
  'w-full px-4 py-4 text-lg rounded-2xl bg-[#1c1d20] border-2 border-gray-700 text-white placeholder-gray-500 focus:outline-none focus:border-[#E6C78B] transition-colors';
const CARD_BASE = 'flex items-center gap-3 p-4 rounded-2xl border-2 text-left transition-colors';
const CARD_UNSELECTED = 'border-gray-700 bg-[#1c1d20] hover:border-gray-500';
const CARD_SELECTED = 'border-[#E6C78B] bg-[#E6C78B]/10';

const formatPrice = (value: number) => `R$ ${Number(value || 0).toFixed(2).replace('.', ',')}`;

/** Limita a 11 dígitos (DDD + número) e formata como (99) 99999-9999 enquanto digita. */
const formatPhoneDisplay = (raw: string): string => {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 11);
  if (!digits) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
};

const WEEKDAY_LABELS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const WEEKDAY_SHORT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const MONTH_LABELS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const BUSINESS_HOURS_DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const timeToMinutes = (time: string): number => {
  const [h, m] = String(time || '').split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};

/** "00:00"/vazio/igual ao primeiro turno = não é um segundo turno de verdade, é só campo zerado no banco. */
const hasMeaningfulSecondShift = (open1?: string, open2?: string, close2?: string): boolean => {
  if (!open2 || !close2) return false;
  if (open2 === '00:00' && close2 === '00:00') return false;
  if (open2 === open1) return false;
  return true;
};

/** Calcula se o estabelecimento está aberto agora, com base no dia/horário atual e nos turnos cadastrados. */
const isEstablishmentOpenNow = (establishment: any): boolean => {
  const now = new Date();
  const dayKey = BUSINESS_HOURS_DAY_KEYS[now.getDay()];
  const day = establishment?.business_hours?.[dayKey];
  if (!day?.enabled) return false;
  const open1 = day.open1 ?? day.open;
  const close1 = day.close1 ?? day.close;
  if (!open1 || !close1) return false;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  if (nowMinutes >= timeToMinutes(open1) && nowMinutes < timeToMinutes(close1)) return true;
  const open2 = day.open2;
  const close2 = day.close2;
  if (hasMeaningfulSecondShift(open1, open2, close2) && nowMinutes >= timeToMinutes(open2) && nowMinutes < timeToMinutes(close2)) {
    return true;
  }
  return false;
};

/** Monta a grade do mês (células vazias de preenchimento + dias), para o calendário de "Escolher outro dia". */
const buildCalendarGrid = (monthDate: Date) => {
  const monthStart = startOfMonth(monthDate);
  const monthEnd = endOfMonth(monthDate);
  const leadingBlanks = monthStart.getDay();
  const days: Date[] = [];
  for (let d = 1; d <= monthEnd.getDate(); d++) {
    days.push(new Date(monthStart.getFullYear(), monthStart.getMonth(), d));
  }
  return { leadingBlanks, days };
};

const ProgressBar = ({ stepIndex, total }: { stepIndex: number; total: number }) => (
  <div className="h-1 w-full bg-white/10">
    <div
      className="h-full bg-[#E6C78B] transition-all duration-300"
      style={{ width: `${Math.min(100, Math.max(0, (stepIndex / total) * 100))}%` }}
    />
  </div>
);

const BookingSimplePage = () => {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  // Aviso da trava "Bloquear novo agendamento se tiver pendente" (fica na tela do telefone).
  const [travaPendenteMsg, setTravaPendenteMsg] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Estabelecimento bloqueado (booking_blocked): guarda os dados para a tela de "inativo" com o WhatsApp dele
  const [blockedEstablishment, setBlockedEstablishment] = useState<any>(null);
  const [establishment, setEstablishment] = useState<any>(null);

  const [step, setStep] = useState<WizardStep>('welcome');
  const [state, setState] = useState<WizardState>(INITIAL_STATE);
  // "Pagar no dinheiro": frase do troco mostrada na tela de confirmado.
  const [cashSummary, setCashSummary] = useState('');
  // "👀 Ver vagas" (opcional: establishments.booking_chat_show_slots): horário escolhido antes do nome.
  const slotFirstRef = useRef(false);
  // "Bloquear cliente": com o telefone informado, cliente bloqueado vê a agenda lotada.
  const clientBookingBlocked = useClientBookingBlocked(establishment?.id, state.clientWhatsapp);
  const [submitting, setSubmitting] = useState(false);

  const [dayAppointments, setDayAppointments] = useState<any[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [showMoreDates, setShowMoreDates] = useState(false);

  const [paymentInfo, setPaymentInfo] = useState<{ appointmentId: string; requirement: PaymentRequirement } | null>(null);
  const [paymentPendingNotice, setPaymentPendingNotice] = useState(false);
  const [pendingRequirement, setPendingRequirement] = useState<PaymentRequirement | null>(null);
  // Escolha feita na tela padrão de pagamento (PIX / cartão) antes de abrir o PaymentModal
  const [preferredPayMethod, setPreferredPayMethod] = useState<BookingPayMethod | null>(null);
  // WhatsApp do estabelecimento (conectado? lembra X antes?) para a tela final
  const [waInfo, setWaInfo] = useState<BookingWhatsappInfo | null>(null);

  // Cupom de desconto (mesma regra das outras telas): assinante não usa.
  const [cupomInput, setCupomInput] = useState('');
  const [cupomAplicado, setCupomAplicado] = useState<AppliedCoupon | null>(null);
  const [applyingCupom, setApplyingCupom] = useState(false);

  // ===== Assinante (detecção pelo telefone + agendamento pelo plano) =====
  const [checkingSubscriber, setCheckingSubscriber] = useState(false);
  const [detectedSubscriber, setDetectedSubscriber] = useState<any>(null);
  const [subscriberFlow, setSubscriberFlow] = useState(false);
  const [subscriberOptions, setSubscriberOptions] = useState<SimpleSubscriberOption[]>([]);
  const [selectedSubscriberIds, setSelectedSubscriberIds] = useState<string[]>([]);
  const [subscriberLimits, setSubscriberLimits] = useState<Record<string, {
    canBook: boolean;
    currentUsage: number;
    monthlyLimit: number | null;
    remaining: number | null;
  }>>({});
  const [loadingSubscriberLimits, setLoadingSubscriberLimits] = useState(false);
  const [subscriberOverallUsage, setSubscriberOverallUsage] = useState<{ currentUsage: number; monthlyLimit: number | null } | null>(null);

  // ===== Assinatura vencida (renovação — mesmo modal do booking normal) =====
  const [expiredSubscriber, setExpiredSubscriber] = useState<any>(null);
  const [renewalPlan, setRenewalPlan] = useState<any>(null);
  const [showRenewModal, setShowRenewModal] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!id) {
        setLoadError('Código do estabelecimento não informado.');
        setLoading(false);
        return;
      }
      const { establishment: est, error } = await loadEstablishmentAndServices(id);
      if (cancelled) return;
      if (error || !est) {
        setLoadError(error || 'Estabelecimento não encontrado.');
      } else if (est._blocked) {
        setBlockedEstablishment(est);
      } else {
        setEstablishment(est);
        void fetchBookingWhatsappInfo(String(est.id || '')).then((info) => {
          if (!cancelled) setWaInfo(info);
        });
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Cliente voltou para a página que estava aberta e ainda está no começo: relê serviços e
  // preços (o dono pode ter mudado). Nunca no meio de um agendamento nem de um pagamento.
  const canRefreshCatalogRef = useRef(false);
  canRefreshCatalogRef.current = Boolean(establishment) && !paymentInfo && (step === 'welcome' || step === 'name' || step === 'phone');
  useRefreshOnReturn(async () => {
    if (!id || !canRefreshCatalogRef.current) return;
    const { establishment: fresh, error, servicesLoadFailed } = await loadEstablishmentAndServices(id);
    if (error || !fresh || fresh._blocked || servicesLoadFailed) return;
    if (!canRefreshCatalogRef.current) return;
    setEstablishment((prev: any) => mergeFreshCatalog(prev, fresh));
  });

  const visibleProfessionals: SimpleProfessional[] = useMemo(() => {
    const list = Array.isArray(establishment?.professionals) ? establishment.professionals : [];
    const visible = list.filter((p: any) => !p?.hidden_from_booking);
    // Assinatura com profissionais exclusivos: trava a lista neles (origem: BookingChatFlow ~278-287)
    if (!subscriberFlow) return visible;
    const lockedMultiIds = Array.isArray(detectedSubscriber?.subscriber_professional_ids)
      ? detectedSubscriber.subscriber_professional_ids.map((x: any) => String(x || '').trim()).filter(Boolean)
      : [];
    const lockedSingleId = String(detectedSubscriber?.subscriber_professional_id || '').trim();
    const lockedIds = lockedMultiIds.length > 0 ? lockedMultiIds : (lockedSingleId ? [lockedSingleId] : []);
    if (lockedIds.length === 0) return visible;
    const locked = visible.filter((p: any) => lockedIds.includes(String(p?.id || '').trim()));
    return locked.length > 0 ? locked : visible;
  }, [establishment, subscriberFlow, detectedSubscriber]);

  // Específicos do profissional (se tiver) ou lista geral sem os bloqueados por categoria —
  // mesma regra da página completa.
  const services: SimpleService[] = useMemo(
    () => servicesForProfessional(establishment, state.professional),
    [establishment, state.professional]
  );

  const toggleService = (service: SimpleService) => {
    if (!state.services.some((sv) => sv.id === service.id)) {
      const commonDays = getCommonBookingWeekdays([...state.services, service]);
      if (commonDays && commonDays.length === 0) {
        toast.error('Esse serviço não é feito nos mesmos dias do que você já escolheu. Agende um de cada vez.');
        return;
      }
    }
    setState((s) => {
      const alreadySelected = s.services.some((sv) => sv.id === service.id);
      return {
        ...s,
        services: alreadySelected ? s.services.filter((sv) => sv.id !== service.id) : [...s.services, service],
      };
    });
  };

  const totalDuration = useMemo(
    () => state.services.reduce((sum, sv) => sum + (Number(sv.duration) || 0), 0),
    [state.services]
  );
  const totalPrice = useMemo(() => state.services.reduce((sum, sv) => sum + (Number(sv.price) || 0), 0), [state.services]);
  const combinedServiceName = useMemo(
    () => state.services.map((sv) => sv.name.trim()).filter(Boolean).join(' + '),
    [state.services]
  );

  // ===== Assinante: derivados da seleção =====
  const isDividedSubscriberPlan = useMemo(
    () => subscriberOptions.some((option) => option.divide_services_enabled),
    [subscriberOptions]
  );
  const selectedSubscriberOptions = useMemo(
    () => subscriberOptions.filter((option) => selectedSubscriberIds.includes(option.id)),
    [selectedSubscriberIds, subscriberOptions]
  );
  const subscriberPlanName = useMemo(
    () => String(subscriberOptions[0]?.plan_name || detectedSubscriber?.subscriptions?.name || '').trim(),
    [subscriberOptions, detectedSubscriber]
  );
  const subscriberWeekdays = useMemo(() => subscriberOptions[0]?.weekdays ?? [], [subscriberOptions]);
  const subscriberEndDate = useMemo(
    () => String(detectedSubscriber?.end_date || '').slice(0, 10),
    [detectedSubscriber]
  );
  const subscriberDuration = useMemo(
    () => selectedSubscriberOptions.reduce((sum, option) => sum + (Number(option.duration) || 0), 0),
    [selectedSubscriberOptions]
  );
  const subscriberServiceName = useMemo(
    () => selectedSubscriberOptions.map((option) => option.name.trim()).filter(Boolean).join(' + '),
    [selectedSubscriberOptions]
  );

  // Valores efetivos usados por data/horário, resumo e confirmação (assinante x normal)
  const effectiveDuration = subscriberFlow ? subscriberDuration : totalDuration;
  const effectiveServiceName = subscriberFlow ? subscriberServiceName : combinedServiceName;
  const hasServiceSelection = subscriberFlow ? selectedSubscriberOptions.length > 0 : state.services.length > 0;

  // Cupom: só cliente normal pagante. O preço com desconto alimenta resumo, pagamento e gravação.
  const cupomElegivel = !subscriberFlow && totalPrice > 0;
  const cupomAtivo = cupomElegivel ? cupomAplicado : null;
  const cupomDesconto = useMemo(
    () => computeCouponDiscount(totalPrice, cupomAtivo),
    [totalPrice, cupomAtivo]
  );
  const precoFinalComDesconto = subscriberFlow ? 0 : cupomDesconto.finalPrice;

  useEffect(() => {
    if (!subscriberFlow) return;
    setCupomAplicado(null);
    setCupomInput('');
  }, [subscriberFlow]);

  const aplicarCupom = async () => {
    setApplyingCupom(true);
    try {
      const result = await validateDiscountCoupon(String(establishment?.id || ''), cupomInput);
      if (!result.ok) {
        setCupomAplicado(null);
        toast.error(result.message);
        return;
      }
      setCupomAplicado(result.coupon);
      setCupomInput(result.coupon.code);
      toast.success(`Cupom aplicado: -${result.coupon.percent}%`);
    } finally {
      setApplyingCupom(false);
    }
  };

  const toggleSubscriberOption = (option: SimpleSubscriberOption) => {
    const limitInfo = subscriberLimits[option.id];
    if (limitInfo && limitInfo.canBook === false) return;
    setSelectedSubscriberIds((prev) => {
      const isSelected = prev.includes(option.id);
      if (isSelected) return prev.filter((id) => id !== option.id);
      // Plano sem divisão de serviços: escolha única (igual ao booking normal)
      if (!option.divide_services_enabled) return [option.id];
      return [...prev, option.id];
    });
  };

  // Detecta assinante depois do telefone (origem: BookingChatFlow ~1250-1285)
  const handlePhoneNext = async () => {
    if (!establishment?.id) return;
    setTravaPendenteMsg(null);
    setCheckingSubscriber(true);
    try {
      // "Ver vagas": cliente bloqueado pelo dono vê o horário como preenchido (sem falar de bloqueio).
      if (slotFirstRef.current && (await isClientBookingBlocked(String(establishment.id), state.clientWhatsapp))) {
        slotFirstRef.current = false;
        setState((s) => ({ ...s, professional: null, services: [], selectedDate: '', selectedTime: '' }));
        toast.error('Poxa, esse horário acabou de ser preenchido 😕');
        setStep('slots');
        return;
      }
      // Trava "Bloquear novo agendamento se tiver pendente": avisa já aqui, antes de escolher tudo.
      const travaPendente = await validatePendingClientBookingLimit(
        state.clientWhatsapp,
        String(establishment.id),
        Boolean((establishment as any)?.limit_client_pending_booking)
      );
      if (!travaPendente.canBook) {
        setTravaPendenteMsg(PENDING_BOOKING_BLOCK_MESSAGE);
        toast.error(PENDING_BOOKING_BLOCK_MESSAGE);
        return;
      }
      const resolved = await resolveSubscriberByPhone(establishment.id, state.clientWhatsapp);
      if (resolved.status === 'active' && resolved.data) {
        const options = await loadSubscriberPlanOptions(establishment.id, resolved.data);
        if (options.length > 0) {
          setDetectedSubscriber(resolved.data);
          setSubscriberOptions(options);
          setSelectedSubscriberIds([]);
          setSubscriberFlow(false); // só ativa quando a pessoa escolher "Usar minha assinatura"
          setExpiredSubscriber(null);
          setRenewalPlan(null);
          try {
            const overall = await checkMonthlyLimit(state.clientWhatsapp, establishment.id, new Date());
            const numericLimit = Number((overall as any)?.monthlyLimit);
            setSubscriberOverallUsage({
              currentUsage: Number((overall as any)?.currentUsage || 0),
              monthlyLimit: Number.isFinite(numericLimit) && numericLimit > 0 ? numericLimit : null,
            });
          } catch {
            setSubscriberOverallUsage(null);
          }
          setStep('subscriber_choice');
          return;
        }
      }
      // Assinatura vencida: oferece renovar (mesmo formato do booking normal)
      if (resolved.status === 'expired' && resolved.data) {
        setDetectedSubscriber(null);
        setSubscriberFlow(false);
        setSubscriberOptions([]);
        setSelectedSubscriberIds([]);
        setExpiredSubscriber(resolved.data);
        setRenewalPlan(await loadSubscriptionPlanForRenewal(establishment.id, resolved.data));
        setStep('expired_choice');
        return;
      }

      // Sem assinatura ativa (ou plano sem serviços): segue o fluxo normal
      setDetectedSubscriber(null);
      setSubscriberFlow(false);
      setSubscriberOptions([]);
      setSelectedSubscriberIds([]);
      setExpiredSubscriber(null);
      setRenewalPlan(null);
      // "Ver vagas": profissional, serviço, dia e horário já escolhidos → direto para o resumo.
      setStep(slotFirstRef.current ? 'summary' : 'professional');
    } finally {
      setCheckingSubscriber(false);
    }
  };

  // Uso/limite de cada serviço do plano — mesma validação central do booking normal
  // (checkMonthlyLimit cuida de limite mensal, contínuo, dividido e bônus).
  useEffect(() => {
    if (!subscriberFlow || !establishment?.id || !detectedSubscriber || subscriberOptions.length === 0) {
      setSubscriberLimits({});
      return;
    }
    let cancelled = false;
    setLoadingSubscriberLimits(true);
    (async () => {
      try {
        const referenceDate = state.selectedDate ? new Date(`${state.selectedDate}T12:00:00`) : new Date();
        const entries = await Promise.all(
          subscriberOptions.map(async (option) => {
            const check = await checkMonthlyLimit(state.clientWhatsapp, establishment.id, referenceDate, {
              id: option.service_id,
              name: option.name || null,
              limit: option.service_limit,
            });
            const numericLimit = Number((check as any)?.monthlyLimit);
            const monthlyLimit = Number.isFinite(numericLimit) && numericLimit > 0 ? numericLimit : null;
            const currentUsage = Number((check as any)?.currentUsage || 0);
            return [option.id, {
              canBook: Boolean((check as any)?.canBook),
              currentUsage,
              monthlyLimit,
              remaining: monthlyLimit ? Math.max(0, monthlyLimit - currentUsage) : null,
            }] as const;
          })
        );
        if (cancelled) return;
        const next: Record<string, { canBook: boolean; currentUsage: number; monthlyLimit: number | null; remaining: number | null }> = {};
        entries.forEach(([key, value]) => { next[key] = value; });
        setSubscriberLimits(next);
      } catch {
        if (!cancelled) setSubscriberLimits({});
      } finally {
        if (!cancelled) setLoadingSubscriberLimits(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subscriberFlow, establishment?.id, detectedSubscriber, subscriberOptions, state.clientWhatsapp, state.selectedDate]);

  // Se um serviço selecionado atingir o limite (ex.: ao trocar a data), desmarca sozinho
  useEffect(() => {
    if (!subscriberFlow) return;
    setSelectedSubscriberIds((prev) => prev.filter((id) => subscriberLimits[id]?.canBook !== false));
  }, [subscriberFlow, subscriberLimits]);

  const isOpenNow = useMemo(() => isEstablishmentOpenNow(establishment), [establishment]);

  const todayStr = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);
  const tomorrowStr = useMemo(() => format(new Date(Date.now() + 86400000), 'yyyy-MM-dd'), []);
  const todayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const [calendarMonth, setCalendarMonth] = useState(() => startOfMonth(new Date()));
  const calendarGrid = useMemo(() => buildCalendarGrid(calendarMonth), [calendarMonth]);

  const isDaySelectable = (d: Date): boolean => {
    if (d < todayStart) return false;
    const dayKey = BUSINESS_HOURS_DAY_KEYS[d.getDay()];
    if (!establishment?.business_hours?.[dayKey]?.enabled) return false;
    // Serviço com dias definidos pela barbearia (ex.: corte infantil só em alguns dias).
    if (!subscriberFlow && !isBookingDayAllowedForServices(state.services, d)) return false;
    if (subscriberFlow) {
      // Plano com dias restritos (origem: BookingChatFlow ~601-611)
      if (subscriberWeekdays.length > 0 && !subscriberWeekdays.includes(dayKey)) return false;
      // Não deixa agendar depois do vencimento da assinatura
      if (subscriberEndDate && format(d, 'yyyy-MM-dd') > subscriberEndDate) return false;
      // Barbearia com "Limitar agendamentos de assinantes": só dias da semana atual.
      if (assinanteSoNaSemanaAtual(establishment) && !diaEstaNaSemanaAtual(format(d, 'yyyy-MM-dd'))) return false;
    }
    return true;
  };

  const pickDate = (dateStr: string) => {
    // 🎬 Barbearia de apresentação: qualquer dia escolhido vira o dia fixo (nas outras, não muda nada).
    const effectiveDateStr = resolveShowcaseDateKey(establishment?.id, dateStr);
    setState((s) => ({ ...s, selectedDate: effectiveDateStr, selectedTime: '' }));
  };

  // Trocou de serviço e o dia escolhido não vale para ele: limpa para escolher de novo.
  useEffect(() => {
    if (subscriberFlow || !state.selectedDate) return;
    if (!isBookingDayAllowedForServices(state.services, state.selectedDate)) {
      setState((s) => ({ ...s, selectedDate: '', selectedTime: '' }));
    }
  }, [state.services, state.selectedDate, subscriberFlow]);

  const selectedDateLabel = useMemo(() => {
    if (!state.selectedDate) return '';
    if (state.selectedDate === todayStr) return 'Hoje';
    if (state.selectedDate === tomorrowStr) return 'Amanhã';
    const [y, m, d] = state.selectedDate.split('-').map(Number);
    const weekday = WEEKDAY_LABELS[new Date(y, m - 1, d).getDay()];
    return `${weekday}, ${state.selectedDate.split('-').reverse().slice(0, 2).join('/')}`;
  }, [state.selectedDate, todayStr, tomorrowStr]);

  useEffect(() => {
    if (step !== 'datetime' || !establishment?.id || !state.selectedDate) return;
    let cancelled = false;
    setLoadingSlots(true);
    loadExistingAppointmentsForDate(establishment.id, state.selectedDate).then((rows) => {
      if (!cancelled) {
        setDayAppointments(rows);
        setLoadingSlots(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [step, establishment?.id, state.selectedDate]);


  const goNext = () => {
    const idx = STEP_ORDER.indexOf(step);
    if (idx >= 0 && idx < STEP_ORDER.length - 1) setStep(STEP_ORDER[idx + 1]);
  };

  const goBack = () => {
    if (step === 'slots') {
      setStep('welcome');
      return;
    }
    // Assinante detectado: o passo anterior ao profissional é a escolha da assinatura
    if (step === 'professional' && detectedSubscriber) {
      setStep('subscriber_choice');
      return;
    }
    const idx = STEP_ORDER.indexOf(step);
    if (idx > 0) setStep(STEP_ORDER[idx - 1]);
  };

  const handleConfirm = async () => {
    if (!establishment?.id || !state.professional || !hasServiceSelection || !state.selectedDate || !state.selectedTime) {
      toast.error('Preencha todas as informações antes de confirmar.');
      return;
    }

    setSubmitting(true);
    try {
      const { userId, error: sessionError } = await ensureGuestSession(state.clientName.trim(), state.clientWhatsapp);
      if (sessionError || !userId) {
        toast.error(sessionError || 'Não foi possível identificar o cliente.');
        return;
      }

      const intervalMinutes = getScheduleIntervalMinutes({
        use60MinuteSchedule: Boolean(establishment?.use_60_minute_schedule),
        use20MinuteSchedule: Boolean(establishment?.use_20_minute_schedule),
        use15MinuteInterval: Boolean(establishment?.use_15_minute_interval),
      });

      const conflict = await checkAppointmentConflict({
        establishmentId: establishment.id,
        professionalRef: state.professional.id,
        targetDate: state.selectedDate,
        targetTime: state.selectedTime,
        durationMinutes: effectiveDuration,
        scheduleIntervalMinutes: intervalMinutes,
      });

      if (!conflict.ok) {
        toast.error(conflict.message || 'Horário indisponível.');
        setStep('datetime');
        return;
      }

      // Trava "Bloquear novo agendamento se tiver pendente" (Ajustes > Automações): conferência final.
      // Mesma regra da página completa. Antes de 01/12/2026 esta página não conferia a opção.
      const travaPendenteFinal = await validatePendingClientBookingLimit(
        state.clientWhatsapp,
        String(establishment.id),
        Boolean((establishment as any)?.limit_client_pending_booking)
      );
      if (!travaPendenteFinal.canBook) {
        setTravaPendenteMsg(PENDING_BOOKING_BLOCK_MESSAGE);
        toast.error(PENDING_BOOKING_BLOCK_MESSAGE);
        setStep('phone');
        return;
      }

      // ===== Assinante: valida vencimento, dias do plano e limites, e cria sem cobrança =====
      if (subscriberFlow) {
        if (subscriberEndDate && state.selectedDate > subscriberEndDate) {
          toast.error(`Sua assinatura vence em ${subscriberEndDate.split('-').reverse().join('/')}. Escolha uma data antes do vencimento ou renove com o estabelecimento.`);
          setStep('datetime');
          return;
        }
        const selectedDayKey = BUSINESS_HOURS_DAY_KEYS[new Date(`${state.selectedDate}T12:00:00`).getDay()];
        if (subscriberWeekdays.length > 0 && !subscriberWeekdays.includes(selectedDayKey)) {
          toast.error('Sua assinatura não permite agendar neste dia da semana.');
          setStep('datetime');
          return;
        }
        // Regras de semana do assinante ("só na mesma semana" e "1 agendamento na semana").
        const regraSemana = await checkSubscriberWeekRules({
          establishment,
          clientWhatsapp: state.clientWhatsapp,
          dateKey: state.selectedDate,
        });
        if (!regraSemana.ok) {
          toast.error(regraSemana.message);
          setStep('datetime');
          return;
        }
        // Revalidação fresca na validação central (limite mensal/contínuo/dividido/bônus)
        for (const option of selectedSubscriberOptions) {
          const check = await checkMonthlyLimit(state.clientWhatsapp, establishment.id, new Date(`${state.selectedDate}T12:00:00`), {
            id: option.service_id,
            name: option.name || null,
            limit: option.service_limit,
          });
          if (!check.canBook) {
            toast.error(check.errorMessage || `Limite da assinatura atingido para ${option.name}.`);
            setStep('service');
            return;
          }
        }

        const subscriptionId = String(
          selectedSubscriberOptions[0]?.subscription_id || detectedSubscriber?.subscription_id || ''
        ).trim() || null;
        const payload = buildSubscriberPayload(buildPayloadInput(userId), subscriptionId);
        const { error: insertError } = await withTimeout(
          supabase.from('appointments').insert([payload]).select('id').single(),
          20000, 'insert (assinante)'
        );
        if (insertError) throw insertError;
        toast.success('Agendamento confirmado!');
        setStep('success');
        return;
      }

      const requirement = await resolvePaymentRequirement({
        establishment,
        // Com desconto: o cliente é cobrado exatamente o que viu no resumo.
        servicePrice: precoFinalComDesconto,
        clientPhone: state.clientWhatsapp,
      });

      // Pagamento obrigatório — cria agendamento e abre PaymentModal
      if (requirement.precisaPagamento) {
        const payload = { ...buildPendingPaymentPayload(buildPayloadInput(userId)), ...couponFieldsForPayload() };
        const { data: inserted, error: insertError } = await withTimeout(
          supabase.from('appointments').insert([payload]).select('id').single(),
          20000, 'insert (pending_payment)'
        );
        if (insertError) throw insertError;
        setPaymentInfo({ appointmentId: String(inserted!.id), requirement });
        setStep('payment');
        return;
      }

      // Pagamento opcional — mostra escolha para o cliente
      if (requirement.permitePagamentoOpcional) {
        setPendingRequirement(requirement);
        setStep('payment_mode');
        return;
      }

      // Sem pagamento — cria e vai direto pra sucesso (+ AFCoins se habilitado)
      await doInsertAndSuccess(userId, 'pagar_local');
    } catch (err: any) {
      console.error('Erro ao confirmar agendamento (booking simples):', err);
      toast.error(err?.message || 'Erro ao confirmar agendamento. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const buildPayloadInput = (userId: string) => ({
    clientId: userId,
    establishmentId: establishment!.id,
    establishmentCode: establishment!.code,
    appointmentDate: state.selectedDate,
    appointmentTime: state.selectedTime,
    professionalId: state.professional!.id,
    professionalName: state.professional!.name,
    serviceName: effectiveServiceName,
    // Preço já com desconto do cupom: pagamento online, comissão e financeiro herdam o valor certo.
    price: precoFinalComDesconto,
    duration: effectiveDuration,
    clientName: state.clientName.trim(),
    clientWhatsapp: state.clientWhatsapp,
  });

  /** Campos de auditoria do cupom (nulos quando não há cupom). */
  const couponFieldsForPayload = () => buildCouponPayloadFields(totalPrice, cupomAtivo);

  const doInsertAndSuccess = async (userId: string, paymentMethod: string, extra?: { observation?: string }) => {
    const input = buildPayloadInput(userId);
    const payload = {
      ...buildNormalPayload(input),
      ...couponFieldsForPayload(),
      payment_method: paymentMethod,
      ...(extra?.observation ? { observation: extra.observation } : {}),
    };
    const { data: inserted, error: insertError } = await withTimeout(
      supabase.from('appointments').insert([payload]).select('id').single(),
      20000, 'insert (normal)'
    );
    if (insertError) throw insertError;
    // AFCoins
    if (isClientAfcoinsEnabledForEstablishment(establishment) && inserted?.id) {
      const afcoinParams = {
        establishmentId: String(establishment!.id),
        appointmentId: inserted.id,
        clientPhone: state.clientWhatsapp,
        clientName: state.clientName.trim(),
        establishment,
      };
      if (isLocalAfcoinPaymentMethod(paymentMethod)) {
        const awarded = await registerAfcoinLocalPayBundle(afcoinParams);
        if (awarded > 0) toast.success(`✨ Você ganhou ${awarded} AFCoins neste agendamento!`);
      } else {
        await registerAfcoinBookingEvent({ ...afcoinParams, rule: 'name_phone_5' });
        const confirmed = await registerAfcoinBookingEvent({ ...afcoinParams, rule: 'booking_confirm_10' });
        if (confirmed) toast.success('✨ Você ganhou +10 AFCoins');
      }
    }
    toast.success('Agendamento confirmado!');
    setStep('success');
  };

  const handlePayLocal = async (extra?: { observation?: string }) => {
    if (!establishment?.id || !state.professional || state.services.length === 0) return;
    setSubmitting(true);
    try {
      const { userId, error } = await ensureGuestSession(state.clientName.trim(), state.clientWhatsapp);
      if (error || !userId) { toast.error('Sessão expirada. Tente novamente.'); return; }
      await doInsertAndSuccess(userId, 'pagar_local', extra);
    } catch (err: any) {
      toast.error(err?.message || 'Erro. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayOnline = async () => {
    if (!establishment?.id || !state.professional || state.services.length === 0 || !pendingRequirement) return;
    setSubmitting(true);
    try {
      const { userId, error } = await ensureGuestSession(state.clientName.trim(), state.clientWhatsapp);
      if (error || !userId) { toast.error('Sessão expirada. Tente novamente.'); return; }
      const payload = { ...buildPendingPaymentPayload(buildPayloadInput(userId)), ...couponFieldsForPayload() };
      const { data: inserted, error: insertError } = await withTimeout(
        supabase.from('appointments').insert([payload]).select('id').single(),
        20000, 'insert (pending_payment optional)'
      );
      if (insertError) throw insertError;
      setPaymentInfo({ appointmentId: String(inserted!.id), requirement: pendingRequirement });
      setStep('payment');
    } catch (err: any) {
      toast.error(err?.message || 'Erro. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  // Chamado quando pagamento é opcional e o cliente fechou o modal — converte pending_payment → pending (pagar local)
  const handlePayLocalFromPending = async () => {
    if (!paymentInfo?.appointmentId || !establishment?.id) return;
    setSubmitting(true);
    try {
      const { error } = await withTimeout(
        supabase
          .from('appointments')
          .update({ status: 'pending', payment_method: 'pagar_local' })
          .eq('id', paymentInfo.appointmentId),
        15000,
        'update to pagar_local'
      );
      if (error) throw error;
      if (isClientAfcoinsEnabledForEstablishment(establishment)) {
        const afcoinParams = {
          establishmentId: String(establishment.id),
          appointmentId: paymentInfo.appointmentId,
          clientPhone: state.clientWhatsapp,
          clientName: state.clientName.trim(),
          establishment,
        };
        const awarded = await registerAfcoinLocalPayBundle(afcoinParams);
        if (awarded > 0) toast.success(`✨ Você ganhou ${awarded} AFCoins neste agendamento!`);
      }
      toast.success('Agendamento confirmado!');
      setStep('success');
    } catch (err: any) {
      toast.error(err?.message || 'Erro. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: '#0f1011' }}>
        <Loader2 className="h-10 w-10 animate-spin" style={{ color: GOLD }} />
      </div>
    );
  }

  if (blockedEstablishment) {
    const digits = String(blockedEstablishment?.whatsapp || '').replace(/\D/g, '');
    const whatsappE164 = digits.length === 0 ? '' : digits.startsWith('55') ? digits : `55${digits}`;
    const mandarMensagemBarbeiro = () => {
      if (!whatsappE164) {
        toast.error('WhatsApp do barbeiro não está cadastrado.');
        return;
      }
      // Mesmo texto da página de booking completa
      const mensagem = encodeURIComponent(
        'Opa, fui agendar no Agendei Fácil e não consegui. O que houve?\n\n' +
        'Preciso agendar e não abriu para mim. Diz: "Página desativada temporariamente".'
      );
      window.open(`https://wa.me/${whatsappE164}?text=${mensagem}`, '_blank', 'noopener,noreferrer');
    };
    return (
      <div className="min-h-screen" style={{ backgroundColor: '#f0f6ff' }}>
        <div className="container-custom py-8">
          <div className="text-center">
            <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
            <h1 className="text-2xl font-bold mb-4 text-gray-900">Estabelecimento Inativo</h1>
            <p className="text-gray-600 mb-4 text-lg">Este estabelecimento está inativo.</p>
            <button
              type="button"
              onClick={mandarMensagemBarbeiro}
              className="inline-flex items-center justify-center mt-2 mb-4 px-5 py-3 rounded-lg bg-green-600 hover:bg-green-700 text-white font-semibold transition-colors"
            >
              Mandar mensagem barbeiro
            </button>
            <div className="mt-1">
              <div className="text-xs text-gray-500">
                {whatsappE164 ? 'Abrirá o WhatsApp para falar com o estabelecimento.' : 'Estabelecimento sem WhatsApp cadastrado.'}
              </div>
            </div>
            <Link to="/" className="text-primary hover:underline">
              Voltar para a página inicial
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-center" style={{ backgroundColor: '#0f1011' }}>
        <div>
          <p className="text-xl font-bold text-white mb-2">Não foi possível abrir o agendamento</p>
          <p className="text-gray-400">{loadError}</p>
        </div>
      </div>
    );
  }

  const stepIndex = STEP_ORDER.indexOf(step);
  const showBackButton = stepIndex > 0 && step !== 'welcome';
  const showProgressChrome = step !== 'payment' && step !== 'payment_mode' && step !== 'success' && step !== 'slots';

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: '#0f1011' }}>
      <div className="sticky top-0 z-10" style={{ backgroundColor: 'rgba(15,16,17,0.95)', backdropFilter: 'blur(8px)' }}>
        <div className="border-b border-white/10 px-4 py-3 flex items-center gap-3">
          {showBackButton ? (
            <button type="button" onClick={goBack} className="p-2 -ml-2 rounded-full hover:bg-white/10" aria-label="Voltar">
              <ChevronLeft className="h-6 w-6 text-white" />
            </button>
          ) : (
            <div className="w-10" />
          )}
          <div className="flex-1 text-center">
            <p className="font-bold text-white truncate">{establishment?.name || 'Agendamento'}</p>
            {stepIndex > 0 && showProgressChrome ? (
              <p className="text-xs text-gray-400">
                Passo {stepIndex} de {STEP_ORDER.length - 1}
              </p>
            ) : step === 'welcome' && establishment?.business_hours ? (
              <div className="inline-flex items-center gap-1.5 mt-0.5">
                <span className={`h-1.5 w-1.5 rounded-full ${isOpenNow ? 'bg-emerald-400 animate-pulse' : 'bg-gray-600'}`} />
                <span className={`text-[11px] font-bold uppercase tracking-wide ${isOpenNow ? 'text-emerald-400' : 'text-gray-500'}`}>
                  {isOpenNow ? 'Aberto agora' : 'Fechado agora'}
                </span>
              </div>
            ) : null}
          </div>
          <div className="w-10" />
        </div>
        {showProgressChrome && <ProgressBar stepIndex={stepIndex} total={STEP_ORDER.length - 1} />}
      </div>

      <div className="flex-1 flex flex-col px-5 py-6 max-w-md w-full mx-auto">
        {step === 'welcome' && (
          <div className="flex-1 flex flex-col items-center text-center gap-6 pt-4">
            {establishment?.logo_url && (
              <img
                src={storagePublicUrlForBrowser(establishment.logo_url, 'avatar')}
                alt={establishment.name}
                className="w-24 h-24 rounded-full object-cover border-2"
                onError={(e) => { fallbackToOriginalStorageImage(e.currentTarget); }}
                style={{ borderColor: GOLD }}
              />
            )}
            <div>
              <h1 className="text-2xl font-extrabold text-white mb-2">Bem-vindo(a), {establishment?.name}!</h1>
              <p className="text-gray-400 text-lg">Vamos marcar seu horário em poucos passos simples.</p>
            </div>
            <button
              type="button"
              className={PRIMARY_BUTTON}
              onClick={() => {
                slotFirstRef.current = false;
                goNext();
              }}
            >
              Começar agendamento
            </button>
            {establishment?.booking_chat_show_slots === true && visibleProfessionals.length > 0 && (
              <button
                type="button"
                onClick={() => setStep('slots')}
                className="-mt-2 w-full min-h-[52px] rounded-2xl border-2 border-green-500/60 bg-green-500/10 px-6 py-3 text-lg font-bold text-green-300 transition-colors hover:bg-green-500/20"
              >
                👀 Ver vagas
                <span className="block text-xs font-medium text-green-200/70">horários livres a partir de hoje</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => { window.location.href = '/view-appointments'; }}
              className="-mt-2 text-sm font-medium text-gray-500 hover:text-gray-300 transition-colors"
            >
              Ver meus agendamentos
            </button>

            {establishment?.business_hours && (
              <div className="mt-8 w-full">
                <div className="flex items-center justify-center gap-2 mb-3 text-gray-500">
                  <Clock className="h-4 w-4" />
                  <span className="text-xs font-bold uppercase tracking-widest">Horário de funcionamento</span>
                </div>
                <div className="rounded-2xl border border-gray-800 bg-[#1c1d20] divide-y divide-gray-800 overflow-hidden text-left">
                  {WEEKDAY_LABELS.map((label, i) => {
                    const dayKey = BUSINESS_HOURS_DAY_KEYS[i];
                    const day = (establishment.business_hours as any)?.[dayKey];
                    const isToday = i === new Date().getDay();
                    const enabled = Boolean(day?.enabled);
                    const open1 = day?.open1 ?? day?.open;
                    const close1 = day?.close1 ?? day?.close;
                    const open2 = day?.open2;
                    const close2 = day?.close2;
                    const isOpenDay = enabled && Boolean(open1) && Boolean(close1);
                    const showSecondShift = hasMeaningfulSecondShift(open1, open2, close2);
                    return (
                      <div
                        key={dayKey}
                        className={`flex items-center justify-between px-4 py-3 text-sm ${isToday ? 'bg-white/5' : ''}`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${isOpenDay ? 'bg-emerald-400' : 'bg-gray-700'}`} />
                          <span className={`font-semibold ${isToday ? 'text-white' : 'text-gray-400'}`}>
                            {label}
                            {isToday && <span className="ml-1.5 text-[10px] font-extrabold uppercase tracking-wide" style={{ color: GOLD }}>hoje</span>}
                          </span>
                        </div>
                        {isOpenDay ? (
                          <span className={isToday ? 'text-white font-semibold' : 'text-gray-400'}>
                            {open1}–{close1}
                            {showSecondShift ? ` · ${open2}–${close2}` : ''}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-gray-600 font-semibold">
                            <X className="h-3.5 w-3.5" />
                            Fechado
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {step === 'slots' && establishment && (
          <div className="flex-1">
            <AvailableSlotsPanel
              variant="inline"
              establishment={establishment}
              professionals={visibleProfessionals}
              servicesForProfessional={(pro) => servicesForProfessional(establishment, pro)}
              forceFullDay={clientBookingBlocked}
              onClose={() => setStep('welcome')}
              onPick={(pick) => {
                slotFirstRef.current = true;
                setState((s) => ({
                  ...s,
                  professional: pick.professional,
                  services: [pick.service],
                  selectedDate: resolveShowcaseDateKey(establishment?.id, pick.date),
                  selectedTime: pick.time,
                }));
                setStep('name');
              }}
            />
          </div>
        )}

        {step === 'name' && (
          <div className="flex-1 flex flex-col gap-6">
            <h2 className="text-2xl font-extrabold text-white">Qual é o seu nome?</h2>
            <input
              type="text"
              autoFocus
              value={state.clientName}
              onChange={(e) => setState((s) => ({ ...s, clientName: e.target.value }))}
              placeholder="Digite seu nome completo"
              className={INPUT_CLASS}
            />
            <button type="button" className={PRIMARY_BUTTON} disabled={state.clientName.trim().length < 2} onClick={goNext}>
              Próximo
            </button>
          </div>
        )}

        {step === 'phone' && (
          <div className="flex-1 flex flex-col gap-6">
            <h2 className="text-2xl font-extrabold text-white">Qual o seu telefone?</h2>
            <p className="text-gray-400">Usamos para confirmar e lembrar do seu horário.</p>
            <input
              type="tel"
              autoFocus
              inputMode="numeric"
              value={formatPhoneDisplay(state.clientWhatsapp)}
              onChange={(e) => setState((s) => ({ ...s, clientWhatsapp: e.target.value.replace(/\D/g, '').slice(0, 11) }))}
              placeholder="(99) 99999-9999"
              maxLength={15}
              className={INPUT_CLASS}
            />
            <button
              type="button"
              className={PRIMARY_BUTTON}
              disabled={state.clientWhatsapp.replace(/\D/g, '').length < 10 || checkingSubscriber}
              onClick={handlePhoneNext}
            >
              {checkingSubscriber ? 'Verificando...' : 'Próximo'}
            </button>
            {travaPendenteMsg ? (
              <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm font-semibold leading-snug text-amber-200">
                {travaPendenteMsg}
              </p>
            ) : null}
          </div>
        )}

        {step === 'subscriber_choice' && detectedSubscriber && (
          <div className="flex-1 flex flex-col gap-5">
            <div className="rounded-2xl border-2 p-5 text-center" style={{ borderColor: GOLD, backgroundColor: 'rgba(230,199,139,0.08)' }}>
              <p className="text-3xl mb-1">👑</p>
              <h2 className="text-2xl font-extrabold text-white mb-1">Você é assinante!</h2>
              {subscriberPlanName && (
                <p className="text-gray-300">
                  Plano <strong style={{ color: GOLD }}>{subscriberPlanName}</strong>
                </p>
              )}
              {subscriberOverallUsage?.monthlyLimit ? (
                <p className="text-sm text-gray-400 mt-2">
                  Você já usou <strong className="text-white">{subscriberOverallUsage.currentUsage}</strong> de{' '}
                  <strong className="text-white">{subscriberOverallUsage.monthlyLimit}</strong> atendimentos
                  {subscriberOverallUsage.monthlyLimit - subscriberOverallUsage.currentUsage > 0
                    ? ` — restam ${subscriberOverallUsage.monthlyLimit - subscriberOverallUsage.currentUsage}`
                    : ' — limite do mês atingido'}
                </p>
              ) : null}
              {subscriberEndDate && (
                <p className="text-xs text-gray-500 mt-1">Assinatura válida até {subscriberEndDate.split('-').reverse().join('/')}</p>
              )}
            </div>

            <button
              type="button"
              className={PRIMARY_BUTTON}
              onClick={() => {
                slotFirstRef.current = false;
                setSubscriberFlow(true);
                setState((s) => ({ ...s, services: [], selectedDate: '', selectedTime: '' }));
                setStep('professional');
              }}
            >
              👑 Usar minha assinatura
            </button>
            <button
              type="button"
              onClick={() => {
                setSubscriberFlow(false);
                setSelectedSubscriberIds([]);
                setStep(slotFirstRef.current ? 'summary' : 'professional');
              }}
              className="w-full min-h-[52px] rounded-2xl text-lg font-bold px-6 py-4 bg-transparent border-2 border-gray-600 text-gray-300 hover:border-gray-400 transition-colors"
            >
              Agendar fora da assinatura
            </button>
            <button
              type="button"
              onClick={() => setStep('phone')}
              className="text-sm font-medium text-gray-500 hover:text-gray-300 transition-colors"
            >
              ← Voltar
            </button>
          </div>
        )}

        {step === 'expired_choice' && expiredSubscriber && (
          <div className="flex-1 flex flex-col gap-5">
            <div className="rounded-2xl border-2 border-amber-500/50 p-5 text-center" style={{ backgroundColor: 'rgba(245,158,11,0.08)' }}>
              <p className="text-3xl mb-1">⚠️</p>
              <h2 className="text-2xl font-extrabold text-white mb-1">Sua assinatura está vencida</h2>
              {String(expiredSubscriber?.end_date || '').slice(0, 10) && (
                <p className="text-gray-300">
                  Venceu em{' '}
                  <strong className="text-amber-300">
                    {String(expiredSubscriber.end_date).slice(0, 10).split('-').reverse().join('/')}
                  </strong>
                </p>
              )}
              <p className="text-sm text-gray-400 mt-2">
                Renove para continuar usando os benefícios do seu plano, ou agende como cliente normal.
              </p>
            </div>

            {renewalPlan && (
              <button type="button" className={PRIMARY_BUTTON} onClick={() => setShowRenewModal(true)}>
                Renovar assinatura
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSubscriberFlow(false);
                setSelectedSubscriberIds([]);
                setStep(slotFirstRef.current ? 'summary' : 'professional');
              }}
              className="w-full min-h-[52px] rounded-2xl text-lg font-bold px-6 py-4 bg-transparent border-2 border-gray-600 text-gray-300 hover:border-gray-400 transition-colors"
            >
              Agendar sem assinatura
            </button>
            <button
              type="button"
              onClick={() => setStep('phone')}
              className="text-sm font-medium text-gray-500 hover:text-gray-300 transition-colors"
            >
              ← Voltar
            </button>
          </div>
        )}

        {step === 'professional' && (
          <div className="flex-1 flex flex-col gap-4">
            <h2 className="text-2xl font-extrabold text-white">Escolha o profissional</h2>
            {visibleProfessionals.length === 0 ? (
              <p className="text-gray-400">Nenhum profissional disponível no momento. Fale diretamente com o estabelecimento.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {visibleProfessionals.map((pro) => (
                  <button
                    key={pro.id}
                    type="button"
                    onClick={() => {
                      setState((s) => ({ ...s, professional: pro }));
                      goNext();
                    }}
                    className={`${CARD_BASE} ${state.professional?.id === pro.id ? CARD_SELECTED : CARD_UNSELECTED}`}
                  >
                    {pro.photo_url ? (
                      <img src={storagePublicUrlForBrowser(pro.photo_url, 'avatar')} alt={pro.name} className="w-14 h-14 rounded-full object-cover shrink-0" onError={(e) => { fallbackToOriginalStorageImage(e.currentTarget); }} />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-[#242628] flex items-center justify-center shrink-0">
                        <User className="h-7 w-7 text-gray-400" />
                      </div>
                    )}
                    <span className="text-lg font-semibold text-white">{pro.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 'service' && subscriberFlow && (
          <div className="flex-1 flex flex-col gap-4 pb-24">
            <h2 className="text-2xl font-extrabold text-white">Escolha o serviço da assinatura</h2>
            <p className="text-gray-400">
              {isDividedSubscriberPlan ? 'Pode escolher mais de um — tudo incluso no seu plano.' : 'Incluso no seu plano, sem custo.'}
            </p>
            {loadingSubscriberLimits && (
              <div className="flex items-center gap-2 text-gray-400 text-sm">
                <Loader2 className="h-4 w-4 animate-spin" style={{ color: GOLD }} />
                Carregando seus limites...
              </div>
            )}
            <div className="flex flex-col gap-3">
              {subscriberOptions.map((option) => {
                const isSelected = selectedSubscriberIds.includes(option.id);
                const limitInfo = subscriberLimits[option.id];
                const blocked = limitInfo?.canBook === false;
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={blocked}
                    onClick={() => toggleSubscriberOption(option)}
                    className={`${CARD_BASE} ${blocked ? 'border-gray-800 bg-[#151618] opacity-60 cursor-not-allowed' : isSelected ? CARD_SELECTED : CARD_UNSELECTED}`}
                  >
                    <div className="w-12 h-12 rounded-xl bg-[#242628] flex items-center justify-center shrink-0">
                      <span className="text-2xl">👑</span>
                    </div>
                    <div className="flex-1">
                      <p className="text-lg font-semibold text-white">{option.name}</p>
                      <p className="text-gray-400">Incluso na assinatura · {option.duration} min</p>
                      {limitInfo?.monthlyLimit ? (
                        <p className={`text-sm font-semibold mt-0.5 ${blocked ? 'text-red-400' : 'text-emerald-400'}`}>
                          {blocked
                            ? `Limite do mês atingido (${limitInfo.currentUsage} de ${limitInfo.monthlyLimit})`
                            : `Você usou ${limitInfo.currentUsage} de ${limitInfo.monthlyLimit} — restam ${limitInfo.remaining}`}
                        </p>
                      ) : null}
                    </div>
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border-2 ${
                        isSelected ? 'border-[#E6C78B] bg-[#E6C78B]' : 'border-gray-600'
                      }`}
                    >
                      {isSelected && <Check className="h-4 w-4 text-black" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 'service' && !subscriberFlow && (
          <div className="flex-1 flex flex-col gap-4 pb-24">
            <h2 className="text-2xl font-extrabold text-white">Escolha o serviço</h2>
            <p className="text-gray-400">Pode escolher mais de um.</p>
            {services.length === 0 ? (
              <p className="text-gray-400">Nenhum serviço cadastrado. Fale diretamente com o estabelecimento.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {services.map((service, idx) => {
                  const isSelected = state.services.some((sv) => sv.id === service.id);
                  return (
                    <button
                      key={service.id ?? `${service.name}-${idx}`}
                      type="button"
                      onClick={() => toggleService(service)}
                      className={`${CARD_BASE} ${isSelected ? CARD_SELECTED : CARD_UNSELECTED}`}
                    >
                      {service.image_url ? (
                        <img
                          src={storagePublicUrlForBrowser(service.image_url, 'avatar')}
                          alt={service.name}
                          className="w-12 h-12 rounded-xl object-cover shrink-0"
                          onError={(e) => { fallbackToOriginalStorageImage(e.currentTarget); }}
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[#242628] flex items-center justify-center shrink-0">
                          <ScissorsLineDashed className="h-6 w-6" style={{ color: GOLD }} />
                        </div>
                      )}
                      <div className="flex-1">
                        <p className="text-lg font-semibold text-white">{service.name}</p>
                        <p className="text-gray-400">
                          {formatPrice(service.price)} · {service.duration} min
                        </p>
                        {getCommonBookingWeekdays([service]) && (
                          <p className="text-sm font-semibold" style={{ color: GOLD }}>📅 Só {formatBookingWeekdays(getCommonBookingWeekdays([service]))}</p>
                        )}
                      </div>
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border-2 ${
                          isSelected ? 'border-[#E6C78B] bg-[#E6C78B]' : 'border-gray-600'
                        }`}
                      >
                        {isSelected && <Check className="h-4 w-4 text-black" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {step === 'datetime' && state.professional && hasServiceSelection && (
          <div className="flex-1 flex flex-col gap-4">
            <h2 className="text-2xl font-extrabold text-white">Escolha data e horário</h2>
            {!subscriberFlow && getCommonBookingWeekdays(state.services) && (
              <p className="text-sm font-semibold" style={{ color: GOLD }}>
                📅 Esse serviço é feito só em {formatBookingWeekdays(getCommonBookingWeekdays(state.services))}.
              </p>
            )}

            {!state.selectedDate ? (
              <div className="flex flex-col gap-3">
                {isDaySelectable(new Date()) && (
                  <button type="button" onClick={() => pickDate(todayStr)} className={`${CARD_BASE} ${CARD_UNSELECTED}`}>
                    <div className="w-12 h-12 rounded-xl bg-[#242628] flex items-center justify-center shrink-0">
                      <Sparkles className="h-6 w-6" style={{ color: GOLD }} />
                    </div>
                    <div className="flex-1">
                      <p className="text-lg font-semibold text-white">Hoje</p>
                      <p className="text-gray-400">{todayStr.split('-').reverse().slice(0, 2).join('/')}</p>
                    </div>
                  </button>
                )}

                {!showMoreDates && (
                  <button
                    type="button"
                    onClick={() => setShowMoreDates(true)}
                    className={`${CARD_BASE} ${CARD_UNSELECTED} justify-center text-center`}
                  >
                    <span className="text-lg font-semibold text-white">Escolher outro dia</span>
                  </button>
                )}

                {showMoreDates && (
                  <div className="rounded-2xl border-2 border-gray-700 bg-[#1c1d20] p-4">
                    <div className="flex items-center justify-between mb-3">
                      <button
                        type="button"
                        onClick={() => setCalendarMonth((m) => subMonths(m, 1))}
                        disabled={isSameMonth(calendarMonth, todayStart)}
                        className="p-2 rounded-full hover:bg-white/10 disabled:opacity-20 disabled:cursor-not-allowed"
                        aria-label="Mês anterior"
                      >
                        <ChevronLeft className="h-6 w-6 text-white" />
                      </button>
                      <p className="text-lg font-bold text-white">
                        {MONTH_LABELS[calendarMonth.getMonth()]} {calendarMonth.getFullYear()}
                      </p>
                      <button
                        type="button"
                        onClick={() => setCalendarMonth((m) => addMonths(m, 1))}
                        className="p-2 rounded-full hover:bg-white/10"
                        aria-label="Próximo mês"
                      >
                        <ChevronRight className="h-6 w-6 text-white" />
                      </button>
                    </div>
                    <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-gray-500 mb-2">
                      {WEEKDAY_SHORT.map((w, i) => (
                        <div key={i}>{w}</div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {Array.from({ length: calendarGrid.leadingBlanks }).map((_, i) => (
                        <div key={`blank-${i}`} />
                      ))}
                      {calendarGrid.days.map((d) => {
                        const dateStr = format(d, 'yyyy-MM-dd');
                        const selectable = isDaySelectable(d);
                        return (
                          <button
                            key={dateStr}
                            type="button"
                            disabled={!selectable}
                            onClick={() => pickDate(dateStr)}
                            className={`aspect-square rounded-xl text-base font-semibold flex items-center justify-center transition-colors ${
                              selectable
                                ? 'bg-[#242628] text-white hover:bg-[#2c2e31] active:scale-95'
                                : 'text-gray-700 cursor-not-allowed'
                            }`}
                          >
                            {d.getDate()}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setState((s) => ({ ...s, selectedDate: '', selectedTime: '' }));
                    setShowMoreDates(false);
                  }}
                  className="flex items-center justify-between gap-3 p-4 rounded-2xl border-2 text-left"
                  style={{ borderColor: GOLD, backgroundColor: 'rgba(230,199,139,0.1)' }}
                >
                  <span className="text-lg font-semibold text-white">{selectedDateLabel}</span>
                  <span className="text-sm font-bold" style={{ color: GOLD }}>
                    Trocar
                  </span>
                </button>

                {loadingSlots ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="h-8 w-8 animate-spin" style={{ color: GOLD }} />
                  </div>
                ) : (
                  <TimeSlotSelector
                    forceFullDay={clientBookingBlocked}
                    selectedDate={new Date(`${state.selectedDate}T00:00:00`)}
                    selectedDuration={effectiveDuration}
                    existingAppointments={dayAppointments}
                    selectedTime={state.selectedTime}
                    onTimeSelect={(time) => {
                      setState((s) => ({ ...s, selectedTime: time }));
                      requestAnimationFrame(() => {
                        document.getElementById('confirmar-horario-btn')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      });
                    }}
                    businessHours={buildBusinessHoursForDate(establishment, new Date(`${state.selectedDate}T00:00:00`))}
                    use15MinuteInterval={Boolean(establishment?.use_15_minute_interval)}
                    use20MinuteSchedule={Boolean(establishment?.use_20_minute_schedule)}
                    use60MinuteSchedule={Boolean(establishment?.use_60_minute_schedule)}
                    filterPastTimes
                    hidePastSlots={state.selectedDate === todayStr}
                    minimumAdvanceMinutes={getMinimumAdvanceMinutes(establishment)}
                    selectedProfessional={state.professional.name}
                    professionalAbsences={state.professional.absences || []}
                    professionalBlockedHours={(state.professional.blocked_hours || {})[state.selectedDate] || []}
                    professionalWorkHours={state.professional.work_hours || null}
                  />
                )}
              </>
            )}

            {state.selectedTime && (
              <div
                className="flex items-center gap-3 rounded-2xl border-2 p-4"
                style={{ borderColor: GOLD, backgroundColor: 'rgba(230,199,139,0.08)' }}
              >
                <Clock className="h-5 w-5 shrink-0" style={{ color: GOLD }} />
                <span className="text-white font-semibold">
                  Horário selecionado: <strong style={{ color: GOLD }}>{state.selectedTime}</strong>
                </span>
              </div>
            )}

            <div id="confirmar-horario-btn">
              <button type="button" className={PRIMARY_BUTTON} disabled={!state.selectedTime} onClick={goNext}>
                Confirmar horário
              </button>
            </div>
          </div>
        )}

        {step === 'summary' && state.professional && hasServiceSelection && (
          <div className="flex-1 flex flex-col gap-6">
            <h2 className="text-2xl font-extrabold text-white">Confirme seu agendamento</h2>
            {subscriberFlow && (
              <div
                className="flex items-center gap-2 rounded-2xl border-2 px-4 py-3"
                style={{ borderColor: GOLD, backgroundColor: 'rgba(230,199,139,0.08)' }}
              >
                <span className="text-xl">👑</span>
                <p className="text-white font-semibold">
                  Agendando pela assinatura{subscriberPlanName ? <> <strong style={{ color: GOLD }}>{subscriberPlanName}</strong></> : null}
                </p>
              </div>
            )}
            <div className="rounded-2xl border-2 border-gray-700 bg-[#1c1d20] p-5 space-y-3 text-lg text-white">
              <p>
                <span className="text-gray-400">Cliente:</span> <strong>{state.clientName}</strong>
              </p>
              <p>
                <span className="text-gray-400">Telefone:</span> <strong>{state.clientWhatsapp}</strong>
              </p>
              <p>
                <span className="text-gray-400">Profissional:</span> <strong>{state.professional.name}</strong>
              </p>

              <div className="border-t border-gray-700 pt-3 space-y-1.5">
                {subscriberFlow ? (
                  <>
                    {selectedSubscriberOptions.map((option) => (
                      <div key={option.id} className="flex items-center justify-between text-base">
                        <span className="text-gray-300">{option.name}</span>
                        <span className="text-emerald-400 font-semibold">Incluso ✓</span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between pt-1.5 border-t border-gray-700">
                      <span className="text-gray-400">Total ({effectiveDuration} min)</span>
                      <strong className="text-emerald-400">Incluso na assinatura 👑</strong>
                    </div>
                  </>
                ) : (
                  <>
                    {state.services.map((sv) => (
                      <div key={sv.id} className="flex items-center justify-between text-base">
                        <span className="text-gray-300">{sv.name}</span>
                        <span>{formatPrice(sv.price)}</span>
                      </div>
                    ))}
                    {cupomAtivo && (
                      <div className="flex items-center justify-between text-base text-emerald-400">
                        <span>Cupom {cupomAtivo.code} (-{cupomAtivo.percent}%)</span>
                        <span>- {formatPrice(cupomDesconto.discountAmount)}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-1.5 border-t border-gray-700">
                      <span className="text-gray-400">Total ({totalDuration} min)</span>
                      {cupomAtivo ? (
                        <span>
                          <span className="line-through text-gray-500 mr-2">{formatPrice(totalPrice)}</span>
                          <strong className="text-emerald-400">{formatPrice(precoFinalComDesconto)}</strong>
                        </span>
                      ) : (
                        <strong style={{ color: GOLD }}>{formatPrice(totalPrice)}</strong>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Cupom de desconto — botões grandes, no padrão simples desta página */}
              {cupomElegivel && (
                <div className="border-t border-gray-700 pt-3">
                  <p className="text-base text-gray-400 mb-2">Tem cupom de desconto?</p>
                  <div className="flex gap-2">
                    <input
                      value={cupomInput}
                      onChange={(e) => setCupomInput(normalizeCouponCode(e.target.value))}
                      placeholder="Digite o cupom"
                      disabled={applyingCupom || Boolean(cupomAtivo)}
                      className="flex-1 min-w-0 px-4 py-3 rounded-xl bg-gray-800 border border-gray-700 text-white text-base placeholder-gray-500 focus:outline-none focus:border-gray-500 disabled:opacity-60"
                    />
                    {cupomAtivo ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCupomAplicado(null);
                          setCupomInput('');
                          toast.success('Cupom removido');
                        }}
                        className="px-4 py-3 rounded-xl bg-gray-700 text-white text-base font-bold shrink-0"
                      >
                        Remover
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={aplicarCupom}
                        disabled={applyingCupom || !cupomInput.trim()}
                        className="px-4 py-3 rounded-xl text-black text-base font-extrabold shrink-0 disabled:opacity-50"
                        style={{ backgroundColor: GOLD }}
                      >
                        {applyingCupom ? '...' : 'Aplicar'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              <p className="border-t border-gray-700 pt-3">
                <span className="text-gray-400">Data:</span> <strong>{state.selectedDate.split('-').reverse().join('/')}</strong>
              </p>
              <p>
                <span className="text-gray-400">Horário:</span> <strong>{state.selectedTime}</strong>
              </p>
            </div>
            <button type="button" className={PRIMARY_BUTTON} disabled={submitting} onClick={handleConfirm}>
              {submitting ? 'Confirmando...' : 'Confirmar agendamento'}
            </button>
          </div>
        )}

        {step === 'payment_mode' && pendingRequirement && (
          <div className="flex-1 flex flex-col">
            {/* Padrão de todas as páginas: PIX, cartão e (discreto) pagar no local */}
            <BookingPaymentChoice
              variant="inline"
              chargeAmount={pendingRequirement.chargeAmount}
              remainingLocalAmount={
                establishment?.advance_payment_percentage === 50 && pendingRequirement.valorAgendamento < precoFinalComDesconto
                  ? precoFinalComDesconto - pendingRequirement.valorAgendamento
                  : 0
              }
              establishmentName={String(establishment?.name || '')}
              afcoinsEnabled={isClientAfcoinsEnabledForEstablishment(establishment)}
              afcoinsOnline={AFCOIN_POINTS_ONLINE}
              afcoinsLocal={AFCOIN_POINTS_LOCAL}
              busy={submitting}
              onPay={(method) => {
                setPreferredPayMethod(method);
                void handlePayOnline();
              }}
              onPayLocal={() => void handlePayLocal()}
              cashAmount={precoFinalComDesconto}
              onPayCash={async (cash) => {
                setCashSummary(cash.summary);
                await handlePayLocal({ observation: cash.note });
              }}
            />
          </div>
        )}

        {step === 'payment' && paymentInfo && establishment && (
          <div className="flex-1">
            {paymentPendingNotice ? (
              <div className="flex flex-col gap-6 text-center items-center justify-center flex-1 py-10">
                <p className="text-xl font-bold text-white">Pagamento não finalizado</p>
                <p className="text-gray-400">
                  {paymentInfo.requirement.permitePagamentoOpcional
                    ? 'Seu agendamento já está confirmado. Você pode pagar agora ou escolher pagar no local.'
                    : 'Seu horário está reservado aguardando o pagamento. Conclua o pagamento para garantir o horário.'}
                </p>
                <button type="button" className={PRIMARY_BUTTON} onClick={() => setPaymentPendingNotice(false)}>
                  Pagar agora
                </button>
                {paymentInfo.requirement.permitePagamentoOpcional && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handlePayLocalFromPending}
                    className="w-full min-h-[52px] rounded-2xl text-lg font-bold px-6 py-4 bg-transparent border-2 border-gray-600 text-gray-300 hover:border-gray-400 transition-colors disabled:opacity-30"
                  >
                    {submitting ? 'Confirmando...' : 'Pagar no local'}
                  </button>
                )}
              </div>
            ) : (
              <PaymentModal
                isOpen
                onClose={() => setPaymentPendingNotice(true)}
                appointmentId={paymentInfo.appointmentId}
                amount={paymentInfo.requirement.chargeAmount}
                initialMethod={preferredPayMethod || undefined}
                establishmentId={establishment.id}
                recipientId={paymentInfo.requirement.pagarmeRecipientId || undefined}
                customerData={{ name: state.clientName, phone: state.clientWhatsapp }}
                cancelAppointmentOnFailure={!paymentInfo.requirement.permitePagamentoOpcional}
                includesPlatformFee={paymentInfo.requirement.cobrarTaxaCliente}
                onPaymentSuccess={() => setStep('success')}
                onPaymentFailure={() => toast.error('Pagamento não confirmado. Tente novamente.')}
              />
            )}
          </div>
        )}

        {step === 'success' && (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-6">
            <div className="w-24 h-24 rounded-full flex items-center justify-center" style={{ backgroundColor: 'rgba(16,185,129,0.12)' }}>
              <CheckCircle2 className="h-14 w-14 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-2xl font-extrabold text-white mb-2">Agendamento confirmado!</h2>
              <p className="text-gray-400 text-lg">
                {state.selectedDate.split('-').reverse().join('/')} às {state.selectedTime} com {state.professional?.name}.
              </p>
              {cashSummary ? (
                <p className="mt-3 text-base text-amber-200 font-semibold">💵 {cashSummary}</p>
              ) : null}
              {buildWhatsappSuccessNote(waInfo) ? (
                <p className="mt-3 text-base text-emerald-300 font-semibold">{buildWhatsappSuccessNote(waInfo)}</p>
              ) : null}
            </div>
            <button
              type="button"
              className={PRIMARY_BUTTON}
              onClick={() => {
                const phone = state.clientWhatsapp.replace(/\D/g, '');
                window.location.href = phone
                  ? `/view-appointments?phone=${encodeURIComponent(phone)}`
                  : '/view-appointments';
              }}
            >
              Ver meus agendamentos
            </button>
          </div>
        )}
      </div>

      {/* Renovação de assinatura vencida — mesmo modal do booking normal (BookingPage ~5744-5779) */}
      {showRenewModal && renewalPlan && establishment && (
        <SubscriptionPixModal
          isOpen={showRenewModal}
          onClose={() => {
            setShowRenewModal(false);
            // Re-verifica o telefone: se a renovação foi paga, entra como assinante ativo
            void handlePhoneNext();
          }}
          initialPrefill={{
            name: String(expiredSubscriber?.subscriber_name || state.clientName || '').trim(),
            whatsapp: String(expiredSubscriber?.subscriber_whatsapp || expiredSubscriber?.client_whatsapp || state.clientWhatsapp || '').trim(),
          }}
          establishmentId={String(establishment.id || '')}
          recipientId={String(establishment.pagarme_recipient_id || '')}
          establishmentName={String(establishment.name || 'este estabelecimento')}
          establishmentWhatsapp={String(establishment.whatsapp || '')}
          subscription={{
            id: String(renewalPlan.id),
            name: String(renewalPlan.name || 'Assinatura'),
            value: Number(renewalPlan.value || 0),
            duration_months: renewalPlan.duration_months ?? null,
          }}
          allowedPix={Boolean(renewalPlan?.payment_pix_enabled ?? true)}
          allowedCard={Boolean(renewalPlan?.payment_card_enabled ?? true)}
          initialFlow="default"
          externalPaymentLink={String(renewalPlan.custom_link || '').trim() || undefined}
          paymentProvider={
            Boolean(establishment?.use_mercadopago_subscription_pix === true) &&
            establishmentHasMercadoPago(establishment)
              ? 'mercadopago'
              : 'pagarme'
          }
        />
      )}

      {step === 'service' && hasServiceSelection && (
        <div className="fixed bottom-0 left-0 right-0 z-20 px-5 pb-5 pt-6 pointer-events-none">
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-32"
            style={{ background: 'linear-gradient(to top, #0f1011 55%, transparent)' }}
          />
          <div className="relative max-w-md mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={goNext}
              className={`${PRIMARY_BUTTON} shadow-xl shadow-black/50 flex items-center justify-center gap-2`}
            >
              <span>
                Continuar · {(subscriberFlow ? selectedSubscriberOptions.length : state.services.length)} serviço
                {(subscriberFlow ? selectedSubscriberOptions.length : state.services.length) > 1 ? 's' : ''}
              </span>
              <span className="opacity-60">·</span>
              <span>{subscriberFlow ? 'Incluso 👑' : formatPrice(totalPrice)}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default BookingSimplePage;
